import type { CraftRecord } from './craftSave.ts';
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { AKARA_STOCK, readBeltBought, type AkaraPotion } from './akaraWares.ts';
import { readGearRested } from './gearRest.ts';
import { kitFor, ROSTER, type Kit } from './classes/index.ts';
import { gearOf, HIRE_LEVEL, readHireOpen, readMercs, type HireOpen, type MercType, type Mercs } from './hire.ts';
import { markGodTier, reopenCleaned, trimItemForge } from './forge.ts';
import type { ClassName } from './classes/kit.ts';
import { CLASS_TREES } from './classes/trees.ts';
import { ENERGY_DAMAGE, energyDamageOf, MAX_LEVEL } from './config.ts';
import { DIFFICULTIES, DIFFICULTY, difficultiesUpTo, isDifficulty, nextDifficulty, type Difficulty } from './difficulty.ts';
import {
  baseCost,
  canEquip,
  fitsSlot,
  gamble,
  gambleItemLevel,
  gambleOffer,
  gambleRefill,
  isGambleSlot,
  imbue,
  imbueBase,
  INVENTORY_COLS,
  INVENTORY_ROWS,
  CARRY_ONE,
  gearTotals,
  levelledTotals,
  isCharm,
  isEssence,
  isJewel,
  isWirtsLeg,
  itemSize,
  runItemLevel,
  handsFit,
  priceLevel,
  readItem,
  rollItem,
  sellPrice,
  STASH_COLS,
  STASH_ROWS,
  STASH_ROWS_BEFORE,
  suitsClass,
  upgradeItem,
  wirtsLeg,
  type EquipSlot,
  type Item,
} from './items.ts';
import { keepUnique, MOST_KEPT, placeFree, slotKey } from './uniquesTab.ts';
import { shortNumber } from './wareText.ts';
import { hardcore, otherMode, saveKeys, saveMode, type SaveMode } from './saveMode.ts';
import { addFallen, packGear, readFallen, type FallenHero } from './fallen.ts';
import { gravesHeld, loadedGen, nextGen, notePlayedBack, playedBack, savedGen } from './graves.ts';
import {
  CHARMS,
  dropAt,
  GEMS_TAB,
  INVENTORY,
  isStashTab,
  laysOut,
  LEGACY_STASH,
  NEW_SHARED_TABS,
  packRows,
  put,
  roomFor,
  settle,
  SHARED_TABS,
  STASH,
  STASH_TABS,
  STORE_PAGE,
  stashTabAccepts,
  type Cell,
  type GridName,
  type GridSize,
  type Origin,
  type SharedTab,
  type StashTab,
} from './itemGrid.ts';
import { HERO, heroDoll, isGearOwner, ownerOf, slotOrigin, type GearOwner, type PaperDoll } from './paperDoll.ts';
import { applyBuild, bankAsStands, captureRun, readKept, readSavedRun, readSnapshot, replayStart, placedPoints, resetRun, resetSnapshot, resetStats, snapshotStart, type RunHost, type SavedRun } from './resume.ts';
import type { RunSaver } from './runSave.ts';
import { bestTier, MAX_TIER, openTerror, readTerror, readTerrorRecord, rollOffers, terrorGambleLevel, terrorOf, tierBox, tierLost, tierRunFits, type TerrorRecord } from './terror.ts';
import { readSiege, type SiegeRecord } from './siege/siege.ts';
import { readGiftDay } from './christmasGift.ts';
import { readCain, readChristmas, readLight, type CainRecord, type ChristmasRecord, type LightRecord } from './quests.ts';
import { boundGrid, isBound } from './questItems.ts';
import { readLeaderboardIdentity, type LeaderboardIdentity } from './leaderboardId.ts';
import { readChase, readChaseSpent } from './chase.ts';
import { isSoj, readClones, readSojSold, type CloneCall } from './clone.ts';
import { readPandemonium, readPandemoniumDone, type PandemoniumCode } from './pandemonium.ts';
import { intoCount, moveEssencesIn, readEssences } from './essences.ts';
import type { UberLevel } from './acts/pandemonium.ts';
import { dropClimb, heroIds, readBorn, readClimbs, syncClimbs, type SavedClimb } from './climb.ts';
import { readLifeCalls, readLifeOut, readLives, type LifeCallOut, type SavedLife } from './hcLife.ts';
import type { ChaseRecord } from '../leaderboard/chase.ts';
import type { HcDeathRecord } from '../leaderboard/record.ts';
import { fromAutoSell, readLootFilter, type LootFilter } from './lootFilter.ts';
import { giftsBack, heldBound, returnChoices, takeMalus, tomesRead, useQuestItem, type QuestUse } from './cainRewards.ts';
import { readModRecords, type ModRecord } from './skillModSave.ts';
import { attempt, diagnostics } from './diagnostics.ts';
import { hasWarlock, WARLOCK } from './warlockSave.ts';
import { warlockInstalled } from './classes/warlockInstalled.ts';
import { COPY_BACK_NOTE, dropAside, holdForWarlock, warlockHeld, WARLOCK_HELD_NOTE, NEWER_BACK_NOTE, newerSaveNote, noteWrite, readAside, recoveredHeroNote, recoveredRunNote, roomForSave, setAside, TERROR_RESTART_NOTE, tell, tierBoxNote, unreadableCopyNote, unreadableHeroNote, unreadableRunNote, unreadableSaveNote, unreadableSnapshotNote, WEB_COPY_BACK_NOTE } from './saveTrouble.ts';
import { keepCopy, newestCopy } from './webCopy.ts';
import type { Element, Player } from './types.ts';
import type { MercWares } from './mercKinds.ts';
import { addCastBase } from './fcr.ts';
import { addFrw } from './frw.ts';
import { editedBlockers, saveProblems } from './saveCheck.ts';
import { sealBroken, sealedJson, sealState } from './saveSeal.ts';
import { BUILD_ID } from './build.ts';
import { ATTRIBUTE_DEFS, ATTRIBUTE_POINTS, difficultySlots, newBuild, reachedStatPoints, redraftRoom, skillSlots, statPoints, type Attribute, type Build } from './upgrades.ts';
import { legitStatPoints } from '../leaderboard/rules.ts';
import { dropPutAway, putAwayItems, readCodeSets, readStoredSets, type WeaponSets } from './weaponSwap.ts';
import { readGearSets, type GearSet } from './gearSets.ts';
import { readBuildKept, type KeptBuild } from './buildKept.ts';

export type PowerUpId =
  | 'strength'
  | 'dexterity'
  | 'vitality'
  | 'energy'
  | 'goldFind'
  | 'magicFind'
  | 'damageReduced'
  | 'replenish'
  | 'rerolls'
  | 'skips'
  | 'banishes'
  | 'resurrect'
  | 'frw'
  | 'fcr'
  | 'sellPrice'
  | 'potions'
  | 'experience'
  | 'firePierce'
  | 'coldPierce'
  | 'lightningPierce'
  | 'poisonPierce'
  | 'physicalPierce'
  | 'mercLife'
  | 'mercResist'
  | 'mercDefense';

/** What a run starts with of the level-up screen's rerolls, skips and banishes, and attribute points (upgrades.ts Build). */
export interface RunAllowance {
  rerolls: number;
  skips: number;
  banishes: number;
  attributes: Record<Attribute, number>;
}

interface PowerUpDef {
  name: string;
  /** What a rank gives, a line per paragraph of it in her hover box. */
  describe: string;
  /** Its `describe` for a hero of `cls` where her class changes it (Energy's rate, HOR-5407). */
  describeFor?: (cls: string) => string;
  /** What it reaches, in grey under that (HOR-528: which hits Dexterity's critical strike chance lands with). */
  note?: string;
  maxRank: number;
  baseCost: number;
  /** The D2 item it lies in Charsi's store as (an items.json base, a floor pickup, Gold, a Small Charm), and sounds like when bought. */
  ware: string;
  /**
   * A ware with ranks past its maximum (HOR-380, extraRankWorth): what one whole rank does, its numbers scaled to show
   * what the ranks past the maximum give (a line per paragraph). The level-up allowances and Resurrect have none.
   */
  endless?: string;
  /** Its `endless` for a hero of `cls` where her class changes it. */
  endlessFor?: (cls: string) => string;
  /** On the hero as a run starts; past the maximum, `rank` has the extra ranks' worth in ranks, a fraction (HOR-380). */
  apply?: (player: Player, rank: number) => void;
  /** On the run's level-up allowance and attribute points as it starts. */
  applyRun?: (run: RunAllowance, rank: number) => void;
  /** On her mercenary's wares (HOR-2544, mercWares), as `apply` on the hero: past the maximum, a fraction. */
  merc?: (wares: MercWares, rank: number) => void;
}

/** Life a second a rank of Charsi's Replenish Life gives (HOR-980: it was 0.5). */
export const CHARSI_REGEN = 0.25;
/** What a rank of each of HOR-1269's wares gives, in percent: Faster Run/Walk, Faster Cast Rate, sell price, potions' life, experience. */
export const CHARSI_FRW = 5;
export const CHARSI_FCR = 4;
export const CHARSI_SELL = 10;
export const CHARSI_POTIONS = 10;
export const CHARSI_EXPERIENCE = 2;
/** What a rank of each of her -% to Enemy Resistance wares gives (HOR-1269), in D2's percent. */
export const CHARSI_PIERCE = 2;
/**
 * What a rank of each of her wares for the mercenary gives (HOR-2544): percent of his own life, points of each of his
 * four resistances, percent of his own Defense.
 */
export const CHARSI_MERC_LIFE = 6;
export const CHARSI_MERC_RESIST = 5;
export const CHARSI_MERC_DEFENSE = 10;

// Charsi's wares: permanent upgrades bought with gold between runs. Many ranks at rising costs (powerUpCost), so gold
// keeps a use once the cheap ones are bought (HOR-123); her gear for sale is below (rollStock).
/** A rank of Energy's spell damage: `cls`'s, or with no hero at hand the classes' range (HOR-5407). */
function energySpell(cls?: string) {
  const pick = (r: number) => +(r * ATTRIBUTE_POINTS * 100).toFixed(2);
  const rates = Object.values(ENERGY_DAMAGE).map(pick);
  const [low, high] = [Math.min(...rates), Math.max(...rates)];
  if (cls || low === high) return `+${cls ? pick(energyDamageOf(cls)) : low}% spell damage`;
  return `+${low} to ${high}% spell damage`;
}

export const POWER_UPS: Record<PowerUpId, PowerUpDef> = {
  // D2's four attributes: each rank is one level-up's attribute pick (HOR-120) made before the run starts, counted on
  // the character screen and doing what that pick does.
  // Past the maximum, what the points do in her box's short words, not the points: a run's starting points stay whole
  // ranks' (resume.ts).
  strength: attributeUpgrade('strength', 'Long Sword', '+5% physical damage, none with a bow'),
  dexterity: attributeUpgrade('dexterity', 'Boots', '+1% critical strike chance\n+3% damage with a bow or claws'),
  vitality: attributeUpgrade('vitality', 'Chain Mail', '+20 to 40 maximum life'),
  energy: attributeUpgrade('energy', 'Amulet', energySpell(), energySpell),
  goldFind: {
    name: 'Gold Find',
    describe: '+10% gold per rank',
    maxRank: 10,
    baseCost: 100,
    ware: 'Gold',
    endless: '+10% gold',
    apply: (p, rank) => {
      p.goldGain += 0.1 * rank;
    },
  },
  magicFind: {
    name: 'Magic Find',
    describe: '+10% better chance of magic items per rank',
    maxRank: 10,
    baseCost: 150,
    ware: 'Ring',
    endless: '+10% magic find',
    apply: (p, rank) => {
      p.magicFind += 10 * rank;
    },
  },
  damageReduced: {
    // D2's Damage Reduced (HOR-747, HOR-1016): physical hits alone, within D2's 50% with gear's and skills'.
    name: 'Damage Reduced',
    describe: 'Damage Reduced by 2% per rank',
    note: 'Only physical hits are reduced',
    maxRank: 5,
    baseCost: 250,
    ware: 'Large Shield',
    endless: 'Damage Reduced by 2%',
    apply: (p, rank) => {
      // Damage Reduced's points, in her one physical pool (combat.ts physicalTaken, HOR-747).
      p.damageReduced = (p.damageReduced ?? 0) + 2 * rank;
    },
  },
  replenish: {
    // Half the card's a rank (upgrades.ts CARD_REGEN, HOR-980): her five ranks give what D2's of Regrowth does (+6-10:
    // 1.2-2 of this game's life a second at D2's rate), where they gave nearly an of Revivification (+15: 2.9).
    name: 'Replenish Life',
    describe: `+${CHARSI_REGEN} life per second per rank`,
    maxRank: 5,
    baseCost: 150,
    ware: 'Healing Potion',
    endless: `+${CHARSI_REGEN} life per second`,
    apply: (p, rank) => {
      p.regen += CHARSI_REGEN * rank;
    },
  },
  rerolls: {
    name: 'Reroll',
    describe: 'One more level-up reroll per run, per rank',
    maxRank: 3,
    baseCost: 300,
    ware: 'Small Charm',
    applyRun: (run, rank) => {
      run.rerolls += rank;
    },
  },
  skips: {
    name: 'Skip',
    describe: 'One more level-up skip per run, per rank',
    maxRank: 3,
    baseCost: 200,
    ware: 'Scroll of Town Portal',
    applyRun: (run, rank) => {
      run.skips += rank;
    },
  },
  banishes: {
    name: 'Banish',
    describe: 'One more level-up banish per run, per rank',
    maxRank: 3,
    baseCost: 300,
    ware: 'Skull Cap',
    applyRun: (run, rank) => {
      run.banishes += rank;
    },
  },
  resurrect: {
    name: 'Resurrect',
    describe: 'Come back at half life\nonce more per run, per rank',
    maxRank: 2,
    baseCost: 1000,
    ware: 'Full Rejuvenation Potion',
    apply: (p, rank) => {
      p.revives += rank;
    },
  },
  // HOR-1269's ten, each a nudge with ranks past the maximum, after the older ones so her window keeps its order.
  frw: {
    // D2's Faster Run/Walk, into her one pool with gear's and the card's, through D2's diminishing returns (frw.ts):
    // alone, the five ranks' 25% run 21% faster.
    name: 'Faster Run/Walk',
    describe: `+${CHARSI_FRW}% Faster Run/Walk per rank`,
    maxRank: 5,
    baseCost: 150,
    ware: 'Heavy Boots',
    endless: `+${CHARSI_FRW}% Faster Run/Walk`,
    apply: (p, rank) => addFrw(p, CHARSI_FRW * rank),
  },
  fcr: {
    // On her base cast rate, outside gear's and the card's pool, and the cap rises by as much (fcr.ts addCastBase, the
    // user, 22 Oct): the five ranks cast 20% more often, a caster already at the cap too (240 where it was 200).
    name: 'Faster Cast Rate',
    describe: `+${CHARSI_FCR}% Faster Cast Rate per rank`,
    note: 'Raises the cast rate cap by the same amount',
    maxRank: 5,
    baseCost: 200,
    ware: 'Circlet',
    endless: `+${CHARSI_FCR}% Faster Cast Rate`,
    apply: (p, rank) => addCastBase(p, CHARSI_FCR * rank),
  },
  sellPrice: {
    // Read off the save as she pays (charsiPays), not the hero: D2 has no stat for it, a vendor paying an item's worth.
    name: 'Sell Price',
    describe: `+${CHARSI_SELL}% gold for what you sell, per rank`,
    maxRank: 5,
    baseCost: 100,
    ware: 'Leather Gloves',
    endless: `+${CHARSI_SELL}% gold for what you sell`,
  },
  potions: {
    // A healing potion's life (pickups.ts drink), and so her mercenary's share of it; a rejuvenation already gives all.
    name: 'Potion Healing',
    describe: `Healing potions heal ${CHARSI_POTIONS}% more per rank`,
    maxRank: 5,
    baseCost: 150,
    ware: 'Sash',
    endless: `Healing potions heal ${CHARSI_POTIONS}% more`,
    apply: (p, rank) => {
      p.potionHealing = (p.potionHealing ?? 0) + CHARSI_POTIONS * rank;
    },
  },
  experience: {
    // D2's +% to Experience Gained (Ondal's Wisdom's 5, on its Elder Staff), with gear's and the shrine's in one stat
    // (experience.ts experienceGained), so D2's brakes still cut it: the level penalty and ExpRatio past 70.
    name: 'Experience',
    describe: `+${CHARSI_EXPERIENCE}% to Experience Gained per rank`,
    maxRank: 5,
    baseCost: 250,
    ware: 'Elder Staff',
    endless: `+${CHARSI_EXPERIENCE}% to Experience Gained`,
    apply: (p, rank) => {
      p.addExperience = (p.addExperience ?? 0) + CHARSI_EXPERIENCE * rank;
    },
  },
  // -% to Enemy Resistance (HOR-1269 with HOR-2408), D2's line on Griffon's Eye, Death's Fathom and the Facets.
  // Her box's lines a rank and past the maximum, D2's item line.
  firePierce: pierceUpgrade('fire', 'Fire Pierce', 'Glowing Orb', [`-${CHARSI_PIERCE}% to Enemy Fire Resistance per rank`, `-${CHARSI_PIERCE}% to Enemy Fire Resistance`]),
  coldPierce: pierceUpgrade('cold', 'Cold Pierce', 'Eldritch Orb', [`-${CHARSI_PIERCE}% to Enemy Cold Resistance per rank`, `-${CHARSI_PIERCE}% to Enemy Cold Resistance`]),
  lightningPierce: pierceUpgrade('lightning', 'Lightning Pierce', 'Diadem', [
    `-${CHARSI_PIERCE}% to Enemy Lightning Resistance per rank`,
    `-${CHARSI_PIERCE}% to Enemy Lightning Resistance`,
  ]),
  poisonPierce: pierceUpgrade('poison', 'Poison Pierce', 'Unraveller Head', [`-${CHARSI_PIERCE}% to Enemy Poison Resistance per rank`, `-${CHARSI_PIERCE}% to Enemy Poison Resistance`]),
  // D2 has none on gear (only Amplify Damage's and Decrepify's curses lower it): this is the first physical pierce.
  physicalPierce: pierceUpgrade('physical', 'Physical Pierce', 'Bone Wand', [
    `-${CHARSI_PIERCE}% to Enemy Physical Resistance per rank`,
    `-${CHARSI_PIERCE}% to Enemy Physical Resistance`,
  ]),
  // HOR-2544's three, for the mercenary fighting for whichever hero runs (the owner: he dies too easily), on his own row's
  // numbers before his gear's (merc.ts setMercLevel). D2's hireling grows by his level and gear alone; his damage is a
  // share of the hero's (HOR-2224), so these are his survival only. Last, so her window keeps its order.
  mercLife: {
    name: 'Mercenary Life',
    describe: `+${CHARSI_MERC_LIFE}% to your mercenary's life per rank`,
    maxRank: 5,
    baseCost: 200,
    ware: 'Heavy Belt',
    endless: `+${CHARSI_MERC_LIFE}% to your mercenary's life`,
    merc: (w, rank) => {
      w.life += CHARSI_MERC_LIFE * rank;
    },
  },
  mercResist: {
    name: 'Mercenary Resistances',
    describe: `+${CHARSI_MERC_RESIST} to your mercenary's resistances per rank`,
    note: 'Adds to all four, up to his maximum',
    maxRank: 5,
    baseCost: 200,
    ware: 'Helm',
    endless: `+${CHARSI_MERC_RESIST} to your mercenary's resistances`,
    merc: (w, rank) => {
      w.resist += CHARSI_MERC_RESIST * rank;
    },
  },
  mercDefense: {
    name: 'Mercenary Defense',
    describe: `+${CHARSI_MERC_DEFENSE}% to your mercenary's Defense per rank`,
    note: "Raises his own Defense, not his gear's",
    maxRank: 5,
    baseCost: 200,
    ware: 'Buckler',
    endless: `+${CHARSI_MERC_DEFENSE}% to your mercenary's Defense`,
    merc: (w, rank) => {
      w.defense += CHARSI_MERC_DEFENSE * rank;
    },
  },
};

export const POWER_UP_IDS = Object.keys(POWER_UPS) as PowerUpId[];

/**
 * Charsi's Strength, Dexterity, Vitality or Energy: +5 starting points of it per rank, as five level-ups' picks would
 * give (upgrades.ts ATTRIBUTE_DEFS), on the run's attributes so the character screen and later picks count from them.
 */
function attributeUpgrade(attribute: Attribute, ware: string, endless: string, endlessFor?: (cls: string) => string): PowerUpDef {
  const def = ATTRIBUTE_DEFS[attribute];
  // What the points do under it, a line per mod as D2's item boxes list them.
  const describe = (text: string) => `+${ATTRIBUTE_POINTS} starting ${def.name} per rank\n${text.replace(/, (?=\+)/g, '\n')}`;
  const { textFor } = def;
  return {
    name: def.name,
    describe: describe(def.text),
    ...(textFor && { describeFor: (cls: string) => describe(textFor(cls)) }),
    ...(endlessFor && { endlessFor }),
    ...(def.note && { note: def.note }),
    maxRank: 10,
    baseCost: 100,
    ware,
    endless,
    apply: (p, rank) => {
      const whole = Math.floor(rank);
      for (let i = 0; i < whole; i++) def.apply(p);
      if (rank > whole) def.apply(p, rank - whole);
    },
    applyRun: (run, rank) => {
      run.attributes[attribute] += ATTRIBUTE_POINTS * rank;
    },
  };
}

/**
 * Charsi's -% to Enemy Resistance of `element` (HOR-1269): CHARSI_PIERCE a rank on Player.pierce, with gear's and the
 * masteries', so it lands as they do (combat.ts heroLowered, HOR-2408): in full on a monster under 100, a fifth of the
 * sum on one still immune. Physical goes through the same path: resistance() reads Player.pierce for every element.
 */
function pierceUpgrade(element: Element, name: string, ware: string, [describe, endless]: [string, string]): PowerUpDef {
  return {
    name,
    describe,
    note: 'Only a fifth of it works on an immune monster',
    maxRank: 5,
    baseCost: 200,
    ware,
    endless,
    apply: (p, rank) => {
      const pierce = (p.pierce ??= {});
      pierce[element] = (pierce[element] ?? 0) + CHARSI_PIERCE * rank;
    },
  };
}

/** The attribute points Charsi's upgrades start a run with, for the character screen between runs. */
export function startingAttributes(save: Save): Record<Attribute, number> {
  const points = (a: Attribute) => ATTRIBUTE_POINTS * (save.ranks[a] ?? 0);
  return { strength: points('strength'), dexterity: points('dexterity'), vitality: points('vitality'), energy: points('energy') };
}

/** Rank `rank + 1`'s price: each rank dearer than the last, a little more steeply each time. */
export const powerUpCost = (id: PowerUpId, rank: number) => Math.round((POWER_UPS[id].baseCost * SimMath.pow(rank + 1, COST_GROWTH)) / 10) * 10;
const COST_GROWTH = 1.5;

// Ranks past the maximum (HOR-380): an endless gold sink. A ware with `endless` keeps a further rank to buy once its
// last is bought, and another after that, each worth less than the one before and costing more, so gold always has a
// use and the power stays a nudge: a hundred of them are less than a difficulty's step in Charsi's ranks
// (docs/balance/2026-10-16-endless-ranks.md). They're kept apart from `ranks` (Save.extraRanks), so what reads whole
// ranks (a run's starting attribute points, the harness's carried kits) reads them as before.

/** The first rank past the maximum is worth this share of a normal rank; the kth, this share over √k. */
const EXTRA_SHARE = 0.2;
/** The kth rank past the maximum costs the last normal rank's price times (1 + k / EXTRA_COST_STEP)². */
const EXTRA_COST_STEP = 4;
/** No more past the maximum than this (the thousandth would cost some 200 million gold): a save saying more wasn't the game's. */
export const MAX_EXTRA_RANKS = 999;

/** The wares that have ranks past their maximum. */
export const ENDLESS_IDS = POWER_UP_IDS.filter((id) => POWER_UPS[id].endless);

/** What the `k`th rank past the maximum (1 is the first) is worth, in normal ranks. */
export const extraRankWorth = (k: number) => EXTRA_SHARE / Math.sqrt(k);

/** What `n` ranks past the maximum are worth in all, in normal ranks. */
export function extraWorth(n: number): number {
  let worth = 0;
  for (let k = 1; k <= n; k++) worth += extraRankWorth(k);
  return worth;
}

/** The `k`th rank past `id`'s maximum's price. */
export const extraRankCost = (id: PowerUpId, k: number) =>
  Math.round((powerUpCost(id, POWER_UPS[id].maxRank - 1) * (1 + k / EXTRA_COST_STEP) ** 2) / 10) * 10;

/** The ranks of `id` bought past its maximum. */
export const extraRanks = (save: Save, id: PowerUpId) => save.extraRanks?.[id] ?? 0;

/** Her row's line where a ware isn't sold in Hardcore (notInHardcore). */
export const NOT_IN_HARDCORE = 'Not in Hardcore';

/**
 * Whether `id` isn't Charsi's in `save`'s mode (HOR-3537): Resurrect, in Hardcore, where the first time her life reaches
 * 0 is her death, as in D2. Its ranks give nothing there either (effectiveRank), so Player.revives stays 0.
 */
export const notInHardcore = (save: Save, id: PowerUpId) => id === 'resurrect' && save.mode === 'hc';

/** The revives Charsi's Resurrect gives a run (Player.revives): its ranks, and none in Hardcore (notInHardcore). */
export const charsiRevives = (save: Save) => (notInHardcore(save, 'resurrect') ? 0 : (save.ranks.resurrect ?? 0));

/**
 * The HUD's row for the run's Resurrects (HOR-2164): how many are `left` of Charsi's, under the kills, or empty for a
 * hero Resurrect gives none (no ranks, or Hardcore). It stays at 0 once they're spent, so she knows the next death ends it.
 */
export const revivesLine = (save: Save, left: number) => (charsiRevives(save) > 0 ? `Resurrects left: ${left}` : '');

/** The price of `id`'s next rank, past the maximum for a ware that has them; null once there's none to buy. */
export function nextRankCost(save: Save, id: PowerUpId): number | null {
  if (notInHardcore(save, id)) return null;
  const rank = save.ranks[id] ?? 0;
  if (rank < POWER_UPS[id].maxRank) return powerUpCost(id, rank);
  const extra = extraRanks(save, id);
  return POWER_UPS[id].endless && extra < MAX_EXTRA_RANKS ? extraRankCost(id, extra + 1) : null;
}

/** Buys `id`'s next rank (nextRankCost) with the save's gold; false, and nothing changed, without the gold or a rank to buy. */
export function buyRank(save: Save, id: PowerUpId): boolean {
  const cost = nextRankCost(save, id);
  if (cost === null || save.gold < cost) return false;
  save.gold -= cost;
  const rank = save.ranks[id] ?? 0;
  if (rank < POWER_UPS[id].maxRank) save.ranks[id] = rank + 1;
  else save.extraRanks = { ...save.extraRanks, [id]: extraRanks(save, id) + 1 };
  return true;
}

/** Most ranks one bulk purchase or price quote covers. */
export const MAX_BULK_RANKS = 999;

/**
 * What the next `count` ranks of `id` cost together, regardless of what the save's gold can afford now; stops at
 * `nextRankCost === null` (maximum without endless ranks, `MAX_EXTRA_RANKS`, or Hardcore's Resurrect). Never changes `save`.
 */
export function ranksCost(save: Save, id: PowerUpId, count: number): { count: number; cost: number } {
  if (!Number.isInteger(count) || count < 1) return { count: 0, cost: 0 };
  // Gold at infinity prices the ranks alone; only the copies below are touched.
  const sim: Save = { ...save, gold: Number.POSITIVE_INFINITY, ranks: { ...save.ranks }, extraRanks: { ...save.extraRanks } };
  let bought = 0;
  let cost = 0;
  for (let i = 0; i < Math.min(count, MAX_BULK_RANKS); i++) {
    const next = nextRankCost(sim, id);
    if (next === null) break;
    buyRank(sim, id);
    cost += next;
    bought++;
  }
  return { count: bought, cost };
}

/** How many ranks of `id` the save's gold buys right now, up to `MAX_BULK_RANKS`, and what they cost together. Never changes `save`. */
export function maxAffordableRanks(save: Save, id: PowerUpId): { count: number; cost: number } {
  const sim: Save = { ...save, ranks: { ...save.ranks }, extraRanks: { ...save.extraRanks } };
  let count = 0;
  let cost = 0;
  for (let i = 0; i < MAX_BULK_RANKS; i++) {
    const next = nextRankCost(sim, id);
    if (next === null || !buyRank(sim, id)) break;
    cost += next;
    count++;
  }
  return { count, cost };
}

/** Buys up to `count` affordable ranks of `id`; returns how many were bought and their total cost. With 0 bought, `save` is untouched. */
export function buyRanks(save: Save, id: PowerUpId, count: number): { bought: number; spent: number } {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BULK_RANKS) return { bought: 0, spent: 0 };
  let bought = 0;
  let spent = 0;
  for (let i = 0; i < count; i++) {
    const cost = nextRankCost(save, id);
    if (cost === null || !buyRank(save, id)) break;
    spent += cost;
    bought++;
  }
  return { bought, spent };
}

/** `id`'s ranks as a run applies them: the whole ones and what those past the maximum are worth. */
const effectiveRank = (save: Save, id: PowerUpId) => (notInHardcore(save, id) ? 0 : (save.ranks[id] ?? 0) + extraWorth(extraRanks(save, id)));

/**
 * For a ware at its maximum that has ranks past it, what Charsi's hover box says of them: how many, the whole bonus the
 * ware gives, its maximum's ranks and those past it together (HOR-2072: a player read the extra ranks' few per cent as
 * his Strength's bonus falling), and what those past it give (both null before the first) and what the next gives,
 * `endless`'s numbers scaled. Null for any other ware.
 */
export function endlessView(save: Save, id: PowerUpId, cls?: string): { extra: number; whole: string | null; total: string | null; next: string } | null {
  const def = POWER_UPS[id];
  if (!def.endless || (save.ranks[id] ?? 0) < def.maxRank) return null;
  const extra = extraRanks(save, id);
  const endless = (cls && def.endlessFor?.(cls)) || def.endless;
  const scaled = (worth: number) => endless.replace(/\d+(\.\d+)?/g, (n) => shortNumber(Number(n) * worth));
  return {
    extra,
    whole: extra > 0 ? scaled(def.maxRank + extraWorth(extra)) : null,
    total: extra > 0 ? scaled(extraWorth(extra)) : null,
    next: extra < MAX_EXTRA_RANKS ? scaled(extraRankWorth(extra + 1)) : '',
  };
}

// Charsi's gear for sale (HOR-123): a few items for the class, magic and rare as a D2 vendor's (uniques stay drop-only),
// rolled at the run's progress and replaced after each run of that class. She asks several times what she pays.
const STOCK_SIZE = 6;
const STOCK_RARES = 2;
/** Minutes into a run the stock is rolled at before the class has a best time to go by. */
const STOCK_FIRST_MINUTE = 5;
const BUY_MARKUP = 4;

/** What Charsi asks for an item. */
export const buyPrice = (item: Item) => Math.round(sellPrice(item) * BUY_MARKUP);

/**
 * What `cls`'s "Reduces all Vendor Prices N%" takes off what Charsi and Gheed ask her: on her gear, a gamble, her Imbue
 * and Buy Back, as D2's takes it off a vendor's goods. Not her ranks, which are this game's own. From what she wears
 * (Edge's, HOR-4744: D2 counts it from any equipped item) and Gheed's Fortune in her Charms window (HOR-1367), one
 * Gheed's (workingCharms); never her mercenary's, as D2's hireling's buys nothing.
 */
export function vendorDiscount(save: Save, cls: ClassName | null): number {
  return cls ? Math.max(0, Math.min(100, gearTotals(save.equippedByClass?.[cls] ?? {}, charmsOf(save, cls)).reducedPrices)) : 0;
}

/** `price` with `cls`'s vendorDiscount off, to the gold. */
export const vendorPrice = (save: Save, cls: ClassName | null, price: number) => Math.round((price * (100 - vendorDiscount(save, cls))) / 100);

/**
 * `cls`'s Magic Find as her save holds it, as the game totals it for her (HOR-7925): what she wears, its jewels and set
 * bonuses, and her Charms window's (gearTotals), its per-level stats at her level (levelledTotals: Skullder's Ire's), and
 * Charsi's Magic Find ranks (applyPowerUps). The server's luck reading divides her rare finds by it
 * (online/src/replays.ts); a shrine's, met in the run, isn't the save's.
 */
export function heroMagicFind(save: Save, cls: ClassName): number {
  const worn = levelledTotals(gearTotals(save.equippedByClass?.[cls] ?? {}, charmsOf(save, cls)), nextHeroLevel(save, cls));
  const ranks = { magicFind: 0 } as Player;
  const rank = effectiveRank(save, 'magicFind');
  if (rank > 0) POWER_UPS.magicFind.apply?.(ranks, rank);
  return (worn.magicFind ?? 0) + ranks.magicFind;
}

/**
 * A fresh stock for `cls`: items as `minute` minutes into a run on `difficulty` drops, the first few rare, and only gear
 * that suits the class, its own weapons with no other class's skills (a drop can be anyone's; her stock is for you).
 */
export function rollStock(cls: ClassName, minute: number, difficulty: Difficulty): Item[] {
  // At the item level of the area a run is in then (runItemLevel, HOR-220), which decides the bases and affixes; her
  // bases the best of their kind in reach, as a D2 vendor's come from its own list, not the treasure classes' chain
  // (DropOptions.bestBases, HOR-330). Its level is the run's minute (a whole one: a whole price), never a hero's clock:
  // drops are priced by items.ts priceLevel (HOR-3051), whose Nightmare and Hell levels would make her ask nearly twice
  // what it is, so hers stays as it was.
  const level = Math.floor(minute) + DIFFICULTY[difficulty].priceMinutes;
  const itemLevel = runItemLevel(Math.floor(minute), difficulty);
  return Array.from({ length: STOCK_SIZE }, (_, i) => {
    const roll = () => rollItem(level, 0, { cls, difficulty, itemLevel, minRarity: i < STOCK_RARES ? 'rare' : 'magic', uniqueBoost: 0, bestBases: true });
    let item = roll();
    for (let tries = 1; tries < STOCK_TRIES && !suitsClass(item, cls); tries++) item = roll();
    return item;
  });
}
/** Rolls per item before settling for one that doesn't suit the class (never, in practice). */
const STOCK_TRIES = 20;

/** Charsi's stock for `cls`, rolled at the hardest difficulty it has opened and that difficulty's best time if it has none. */
export function stockFor(save: Save, cls: ClassName): Item[] {
  if (ensureStock(save, cls)) writeSave(save);
  return save.stockByClass[cls]!;
}

/** stockFor's roll without the write (saveActions.ts `shopShown`, HOR-7088): whether `cls`'s stock was rolled now. */
export function ensureStock(save: Save, cls: ClassName): boolean {
  if (save.stockByClass[cls]) return false;
  const difficulty = save.unlocked[cls] ?? 'normal';
  save.stockByClass[cls] = rollStock(cls, Math.max(STOCK_FIRST_MINUTE, save.bestTimes[difficulty] / 60), difficulty);
  return true;
}

/**
 * A run of `cls` has ended `minutes` in on `difficulty`: her stock is replaced, as far along as the run got (or
 * further), and her gamble at the class's level (gambleLevel) after it.
 */
export function restock(save: Save, cls: ClassName, difficulty: Difficulty, minutes: number) {
  save.stockByClass[cls] = rollStock(cls, Math.max(STOCK_FIRST_MINUTE, minutes, save.bestTimes[difficulty] / 60 - 5), difficulty);
  save.gambleByClass[cls] = rollGamble(save, cls);
  // Akara's caster weapons (HOR-3298): new ones as her window next shows them (akaraWares.ts akaraStockFor).
  if (save.akaraByClass?.[cls]) {
    const { [cls]: _, ...rest } = save.akaraByClass;
    if (Object.keys(rest).length) save.akaraByClass = rest;
    else delete save.akaraByClass;
  }
  setImbueBase(save, cls, null);
  // Its run has had its restock.
  if (save.underway?.cls === cls) delete save.underway;
}

// A run left without its end (HOR-324). Her stock is replaced as a run ends or is left (Game.bankGold: death, Baal, Save
// and Exit), never as the page hides, since the run goes on when it's back. So the save marks the run under way as it
// starts (Save.underway), and its end's restock clears the mark. A mark still there as the game opens is a run the page
// never came back to (a closed tab, a crash, a reload): she restocks for it then, before her window can open, as Save
// and Exit would have. Only the tab that plays reads it (oneTab.ts): another tab's run is under way, not left.

/** A run under way (Save.underway): its hero and difficulty, and how many minutes in it was as the page last hid. */
export interface Underway {
  cls: ClassName;
  difficulty: Difficulty;
  minutes: number;
}

/** No run is longer than a day: a mark saying so wasn't written by the game. */
const MAX_RUN_MINUTES = 24 * 60;

/** A run of `cls` on `difficulty` is under way, `minutes` in. The caller writes the save. */
export function runUnderway(save: Save, cls: ClassName, difficulty: Difficulty, minutes: number) {
  save.underway = { cls, difficulty, minutes: Math.min(Math.max(0, minutes), MAX_RUN_MINUTES) };
}

/** The run left under way as the game opens, if any, has its restock now, as far along as it got, and is written. */
export function restockLeft(save: Save): boolean {
  const left = save.underway;
  if (!left) return false;
  restock(save, left.cls, left.difficulty, left.minutes);
  writeSave(save);
  return true;
}

/** The mark from a stored save, onto `save` (whose unlocked difficulties are in): dropped unless the game could have written it. */
function readUnderway(save: Save, raw: unknown) {
  if (!isRecord(raw)) return;
  const { cls, difficulty, minutes } = raw;
  if (!CLASSES.includes(cls as ClassName) || !isDifficulty(difficulty) || !unlockedDifficulties(save, cls as ClassName).includes(difficulty)) return;
  if (isNumber(minutes) && minutes >= 0 && minutes <= MAX_RUN_MINUTES) save.underway = { cls: cls as ClassName, difficulty, minutes };
}

// Gambling (HOR-173), D2's gold sink: unidentified bases at a price that grows with the character's level, each a
// magic item, now and then a rare and rarely a unique once bought (items.ts gamble). Her offer for each class is kept
// in the save and replaced after each of its runs, as her stock is, and by the gamble's Reroll (HOR-2351): free, as
// D2's offer changes free whenever its window opens again. It changes only which bases lie there and what each was
// upgraded to as it filled (HOR-5561, as D2's), never a base's price, the item levels' range or the odds, and the ring
// and amulet are always among them.
const GAMBLE_SIZE = 12;
/** Character levels for each time the base's cost is added to the price again. */
const GAMBLE_PRICE_LEVELS = 40;

/**
 * D2's character level for gambling, for `cls`, and the difficulty it's on. A run's own level resets with each run
 * (and still stands some levels over its monsters, experience.ts killExperience), so it's the level of the monsters the class has fought
 * furthest: drops' item level at its best time on each difficulty it has opened (runItemLevel), the highest of them. A
 * D2 character's level keeps about with the monsters it fights, and like it this never goes down. `tier` is the best
 * cleared Terror tier where it's the tiers' (0 elsewhere), which prices what she gambles and imbues (priceLevel).
 */
export function gambleLevel(save: Save, cls: ClassName): { clvl: number; difficulty: Difficulty; tier: number } {
  let level = { clvl: 0, difficulty: 'normal' as Difficulty, tier: 0 };
  for (const difficulty of unlockedDifficulties(save, cls)) {
    const clvl = runItemLevel(save.bestTimes[difficulty] / 60, difficulty);
    if (clvl > level.clvl) level = { clvl, difficulty, tier: 0 };
  }
  // The Terror tiers (HOR-558): the best cleared tier's monster level, up to 99, in Hell.
  const terror = terrorGambleLevel(save, cls);
  if (terror > level.clvl) level = { clvl: terror, difficulty: 'hell', tier: bestTier(save, cls) };
  return level;
}

/**
 * Her gamble for `cls`: rolled when first shown and replaced after each of its runs, as her stock is. An offer kept
 * from before HOR-5561 (an elite base, a scepter), or from before its window's decisions were kept with it
 * (Item.gambleRoll), is rolled again (items.ts isGambleSlot).
 */
export function gambleFor(save: Save, cls: ClassName): Item[] {
  if (ensureGamble(save, cls)) writeSave(save);
  return save.gambleByClass[cls]!;
}

/** gambleFor's roll without the write (saveActions.ts `shopShown`, HOR-7088): whether `cls`'s offer was rolled now. */
export function ensureGamble(save: Save, cls: ClassName): boolean {
  const offer = save.gambleByClass[cls];
  if (offer && offer.every(isGambleSlot)) return false;
  save.gambleByClass[cls] = rollGamble(save, cls);
  return true;
}

/** Her gamble's Reroll (HOR-2351): another offer for `cls`, free. The caller writes the save. */
export function rerollGamble(save: Save, cls: ClassName): Item[] {
  return (save.gambleByClass[cls] = rollGamble(save, cls));
}

/** A fresh offer: the gamble's bases (items.ts GAMBLE_CHAINS) at the class's level. */
function rollGamble(save: Save, cls: ClassName): Item[] {
  const { clvl, difficulty, tier } = gambleLevel(save, cls);
  return gambleOffer(priceLevel(difficulty, clvl, tier), clvl, cls, GAMBLE_SIZE);
}

/** What she asks to gamble on `item`, at character level `clvl`: its base's cost, raised with the level as D2's is. */
export const gamblePrice = (item: Item, clvl: number) => Math.round((baseCost(item) * (1 + clvl / GAMBLE_PRICE_LEVELS)) / 10) * 10;

/**
 * Gambles on `offered`, one of her offer's places, for `cls`: on the base and at the item level its window decided as
 * it filled (Item.gambleRoll, items.ts gambleOffer), its quality and affixes rolled there (items.ts gamble). Her offer
 * keeps the place's base, another of it in its place with its item level and upgrade decided anew (items.ts
 * gambleRefill), so a ring can be gambled again and again; the caller writes the save.
 */
export function gambleOn(save: Save, cls: ClassName, offered: Item, cost: number): Item {
  const { clvl, difficulty, tier } = gambleLevel(save, cls);
  const ilvl = offered.gambleRoll?.ilvl ?? gambleItemLevel(clvl);
  const offer = save.gambleByClass[cls];
  const refill = offer?.some((item) => item.id === offered.id) && gambleRefill(offered, clvl);
  if (offer && refill) save.gambleByClass[cls] = offer.map((item) => (item.id === offered.id ? refill : item));
  // Priced as a drop of its item level where she has fought furthest (HOR-3051), and sold back for no more than `cost`.
  return boughtFor(gamble(offered, ilvl, priceLevel(difficulty, ilvl, tier), cls), cost);
}

// D2's Imbue (HOR-380), Charsi's reward for Tools of the Trade: she makes a plain item a rare, and here one of its
// uniques (HOR-5887, items.ts imbue). D2 gives it once; here
// it's a gold sink that gives loot, repeatable at a price that rises with each one. She shows the class a white base of
// its own kinds at its gamble level (gambleLevel: the item level of the furthest it has fought), and imbues it into a
// unique of that item level, into the hero's inventory; another base takes its place.

/** An Imbue costs this many gambles on its base at first, then more with each one (IMBUE_GROWTH). */
const IMBUE_GAMBLES = 3;
const IMBUE_GROWTH = 1.5;
/** More Imbues than a save could have paid for. */
const MAX_IMBUES = 100_000;

/** The white base Charsi shows `cls` to imbue: rolled when first shown and kept until imbued or the class's next run. */
export function imbueFor(save: Save, cls: ClassName): Item {
  if (ensureImbue(save, cls)) writeSave(save);
  return save.imbueByClass![cls]!;
}

/** imbueFor's roll without the write (saveActions.ts `shopShown` and `imbue`, HOR-7088): whether `cls`'s base was rolled now. */
export function ensureImbue(save: Save, cls: ClassName): boolean {
  if (save.imbueByClass?.[cls]) return false;
  const { clvl, difficulty, tier } = gambleLevel(save, cls);
  const ilvl = Math.max(clvl, 1);
  setImbueBase(save, cls, imbueBase(priceLevel(difficulty, ilvl, tier), ilvl, cls));
  return true;
}

/** `cls`'s base to imbue, or none (rolled anew when next shown); the field goes once no class has one. */
function setImbueBase(save: Save, cls: ClassName, base: Item | null) {
  const bases = { ...save.imbueByClass };
  if (base) bases[cls] = base;
  else delete bases[cls];
  if (Object.keys(bases).length > 0) save.imbueByClass = bases;
  else delete save.imbueByClass;
}

/** What the next Imbue of `base` costs `cls`: IMBUE_GAMBLES gambles on it at the class's level, growing with each Imbue. */
export function imbueCost(save: Save, cls: ClassName, base: Item): number {
  const uses = save.imbues ?? 0;
  return vendorPrice(save, cls, Math.round((gamblePrice(base, gambleLevel(save, cls).clvl) * IMBUE_GAMBLES * SimMath.pow(uses + 1, IMBUE_GROWTH)) / 10) * 10);
}

/**
 * Charsi imbues the base she shows `cls` (imbueFor): paid for with the save's gold, it's a unique of its base (a rare where it has none) at the
 * class's item level, put into the hero's inventory, and she shows another base. Null, and nothing changed, without the
 * gold (or a Horadric Malus, HOR-1636) or the room.
 */
export function imbueOn(save: Save, cls: ClassName): Item | null {
  ensureImbue(save, cls);
  const base = save.imbueByClass![cls]!;
  const cost = imbueCost(save, cls, base);
  const bag = (save.inventoryByClass[cls] ??= []);
  const cell = roomFor(bag, base, INVENTORY);
  // A Horadric Malus in her inventory pays instead of the gold, and her price doesn't rise for it (HOR-1636).
  const malus = takeMalus(save, cls, false);
  if ((!malus && save.gold < cost) || !cell) return null;
  const { clvl, difficulty, tier } = gambleLevel(save, cls);
  const ilvl = Math.max(clvl, 1);
  const item = imbue(base, ilvl, priceLevel(difficulty, ilvl, tier), cls);
  if (malus) takeMalus(save, cls);
  else {
    save.gold -= cost;
    save.imbues = (save.imbues ?? 0) + 1;
    boughtFor(item, cost);
  }
  put(bag, item, cell);
  setImbueBase(save, cls, null);
  return item;
}

// Buying back (HOR-261). A D2 vendor puts what you sell among her wares, at her own price, until you leave the game.
// Here a game is a hero's run and the visits to Charsi after it: what a hero sells, Shift-clicked away in a run or to
// her window between runs, stays with her until that hero's next run starts (as her stock for it is rolled after the
// run before). It's offered back only between runs, on a page of her store in every window of hers, the menu's too:
// as many as that page holds (her 10×10 grid, packed as she lays wares out), the oldest going first when it's full.

/** An item sold to Charsi, and the hero who sold it. */
export interface SoldItem {
  item: Item;
  cls: ClassName;
}

/** One item per cell of her page at most, the most a save can list before it's packed. */
const MAX_SOLD = STORE_PAGE.columns * STORE_PAGE.rows;

/**
 * What Charsi pays for `item`: its price (items.ts sellPrice) with the save's Sell Price ranks (HOR-1269), those past
 * the maximum with them. Never more than it cost (Item.paid), as no D2 vendor pays more than she asked: a gamble or an
 * Imbue, priced by the hero's level where the item is by its Terror tier's (HOR-3533), and her stock, Akara's and her
 * Buy Back, whose four times the plain price (buyPrice) the vendors' discount takes from (HOR-4744's follow-up: no buy
 * and sale makes gold, whatever the ranks and the discount).
 */
export const charsiPays = (save: Save, item: Item) =>
  Math.min(item.paid ?? Infinity, Math.round(sellPrice(item) * (1 + (CHARSI_SELL / 100) * effectiveRank(save, 'sellPrice'))));

/** `item`, bought from a vendor for `cost` gold (a gamble, an Imbue, a ware, a Buy Back): she pays no more for it (charsiPays). */
export function boughtFor(item: Item, cost: number): Item {
  item.paid = cost;
  return item;
}

/** `cls` sells `item` to Charsi: its gold, and it goes onto her Buy Back page, the newest first. Returns the gold. */
export function sellTo(save: Save, cls: ClassName, item: Item): number {
  const price = soldOff(save, cls, item);
  save.gold += price;
  return price;
}

/**
 * `cls` sells `item` to Charsi without the gold going into the bank: onto her Buy Back page as sellTo has it, its price
 * returned for the caller to pay. AUTO SELL's sale in a run (HOR-1265, autoSell.ts) pays the run's gold, which the bank
 * takes as the run ends (runSave.ts RunGold), as a gold pile picked up does.
 */
export function soldOff(save: Save, cls: ClassName, item: Item): number {
  const price = charsiPays(save, item);
  delete item.at;
  setSold(save, [{ item, cls }, ...(save.sold ?? [])]);
  return price;
}

/**
 * Sells the item in the hand to Charsi (HOR-181): put down on her panel, or by portrait's Sell button (HOR-393). Its
 * gold and her Buy Back page as sellTo has them, for the hero who picked it up. Wirt's Leg stays in the hand, refused
 * (HOR-376), as Cain's quest items do (HOR-1636); null with nothing in hand.
 */
export function sellHeld(save: Save): { item: Item; cls: ClassName; price: number } | 'refused' | null {
  const held = save.cursor;
  if (!held) return null;
  if (isWirtsLeg(held.item) || heldBound(save, held.cls, held.item)) return 'refused';
  delete save.cursor;
  return { item: held.item, cls: held.cls, price: sellTo(save, held.cls, held.item) };
}

/**
 * What Charsi has to sell back, the newest first. Never a Stone of Jordan whose sale counted for the Diablo Clone
 * (`Save.sojSold`, clone.ts sojSold): it's spent (HOR-9205, the owner, 7 Dec: "you should not be able to rebuy it"), so
 * her page, buyBack and the server's buyBack save action, which all read this list, never offer it. One sold with no
 * Terror tiers open counted nothing, and stays. `keepSpent`: the page as builds before HOR-9205 had it, spent Stones
 * and all, for an open run's own moves from such a build (saveActions.ts ActionEnv `oldBuild`).
 */
export function soldItems(save: Save, keepSpent = false): SoldItem[] {
  const sold = save.sold ?? [];
  const spent = save.sojSold;
  return spent?.length && !keepSpent ? sold.filter(({ item }) => !(isSoj(item) && spent.includes(item.id))) : sold;
}

/** The newest of `sold` that her page holds (the rest, the oldest, are gone), on the save; unset while empty. */
function setSold(save: Save, sold: SoldItem[]) {
  const spots = packRows(sold.map(({ item }) => itemSize(item)), STORE_PAGE);
  const full = spots.indexOf(null);
  const kept = full < 0 ? sold : sold.slice(0, full);
  if (kept.length > 0) save.sold = kept;
  else delete save.sold;
}

/** Whether `item` may be placed on `grid`: any inventory or Charms, a stash tab by its own rule (stashTabAccepts). */
const gridAccepts = (grid: GridName, item: Pick<Item, 'type'>) => !isStashTab(grid) || stashTabAccepts(grid, item);

/**
 * Where `sold` goes once bought back by `buyer`: the inventory of the hero she trades with, or with none (the menu's
 * window) the seller's, else the seller's stash, its personal tab and then the shared ones (HOR-405); a jewel may use
 * the Gems tab, nothing else does. Null with no room for it.
 */
export function buybackRoom(save: Save, sold: SoldItem, buyer: ClassName | null): { items: Item[]; cell: Cell } | { count: true; items?: undefined } | null {
  // An essence comes back into the count (HOR-8315), which always has room.
  if (isEssence(sold.item)) return { count: true };
  // A spent quest item's copy sold (HOR-2982) comes back where a quest item lies: an inventory or a personal tab.
  const grids = (buyer ? ['inventory' as const] : ['inventory' as const, ...STASH_TABS]).filter((grid) => gridAccepts(grid, sold.item) && (!isBound(sold.item) || boundGrid(grid)));
  const cls = buyer ?? sold.cls;
  for (const grid of grids) {
    const items = gridItems(save, cls, grid);
    const size = gridSize(grid);
    const cell = roomFor(items, sold.item, size);
    if (cell) return { items, cell };
  }
  return null;
}

/**
 * `buyer` (null: from the menu) buys `sold` back at her price (buyPrice), into buybackRoom's grid. The item comes back
 * as it was sold, its mods and a unique's stats with it; null, and nothing changed, without the gold, the room, or it.
 * `keepSpent`: soldItems's.
 */
export function buyBack(save: Save, sold: SoldItem, buyer: ClassName | null, keepSpent = false): Item | null {
  const price = vendorPrice(save, buyer, buyPrice(sold.item));
  const list = soldItems(save, keepSpent);
  if (save.gold < price || !list.includes(sold)) return null;
  const room = buybackRoom(save, sold, buyer);
  if (!room) return null;
  save.gold -= price;
  setSold(save, list.filter((entry) => entry !== sold));
  if ('count' in room) intoCount(save, boughtFor(sold.item, price));
  else put(room.items, boughtFor(sold.item, price), room.cell);
  return sold.item;
}

/** `cls` starts a run: what it sold before is gone from her page, as D2's is once you leave the game. */
export function expireSold(save: Save, cls: ClassName) {
  if (save.sold) setSold(save, save.sold.filter((entry) => entry.cls !== cls));
}

/**
 * Her Buy Back page from a save: a list of a known hero and an item readItem accepts, each a clean copy with no cell,
 * no more than her page holds. A stored save keeps what of it makes sense; an imported one (`strict`) is refused over
 * anything this version wouldn't have written.
 */
function readSold(save: Save, raw: unknown, strict: boolean): string | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw) || (strict && raw.length > MAX_SOLD)) return strict ? NOT_A_SAVE : null;
  const sold: SoldItem[] = [];
  for (const entry of raw.slice(0, MAX_SOLD)) {
    const cls = isRecord(entry) && CLASSES.includes(entry.cls as ClassName) ? (entry.cls as ClassName) : null;
    if (!cls) {
      if (strict) return NOT_A_SAVE;
      continue;
    }
    const item = readItem((entry as Record<string, unknown>).item);
    if (!item) {
      if (strict) return UNKNOWN_GEAR;
      continue;
    }
    delete item.at;
    sold.push({ item, cls });
  }
  setSold(save, sold);
  return null;
}

// ——— The class's one hero (HOR-2240, docs/design/2026-10-22-one-hero.md) ———
//
// A class has one hero, and she is its progress (Model A): her level, attribute points and build as her last bank left
// her (`kept`: as the last Baal she killed, on any difficulty, or the last tier she cleared, fell: resume.ts
// takeSnapshot), and her run under way (`run`, resume.ts SavedRun, HOR-314), which CONTINUE starts over. Her gear,
// inventory, personal stash tab, hirelings and Cain's record are the class's, as are the difficulties open, Baal slain,
// the Terror ladder and Akara's free resets taken (Save.unlocked, baalSlain, terror, resets): hers while she is its hero.
// Every other copy a version 9 save held (HOR-465's kept heroes, a saved run of another one) is a retired hero
// (Save.retired), never deleted: Akara lists them and swaps one back in, and a lower copy's saved run plays out once
// first (`playOut`).

/** A class's one hero (HOR-2240). Unset (or empty): a new hero, at level 1. */
export interface Hero {
  /**
   * She as her last bank kept her: the last Baal she killed, on any difficulty, or the last Terror tier she cleared, as
   * he fell and again as she took his portal (resume.ts takeSnapshot: a saved run of Act V, on the difficulty she beat,
   * Hell for a tier). A waypoint row starts her from it, and a death sends her back to it. Unset: no bank since her start
   * or her restart, so a death sends her back to level 1.
   */
  kept?: SavedRun;
  /** Her run under way (HOR-314): its act as it began (HOR-2276), which CONTINUE starts over. Unset with none. */
  run?: SavedRun;
  /** She was restarted from level 99 (HOR-2278): D2's full-set glow, for good. */
  glow?: true;
  /** Her best Terror tier while the tiers are shut after a restart (HOR-2277): the record's again once they open. */
  best?: number;
  /**
   * The most of Lam Esen's Tomes a bank of hers has stood at (HOR-3213, tomesAt), noted as another replaces it
   * (bankHero, bankSavedRun): a hero banked past Nightmare's Act III who replays Normal and is banked at its Baal keeps
   * Nightmare's Tome (tomesReached), as D2's quest is done for good, and Akara's re-draft no longer takes its five points
   * (legitMost). Unset below Normal's own: a new hero's, and a restart's, which starts her over.
   */
  tomes?: number;
  /**
   * Hardcore's mark on a hero who never ranks again (HOR-3539, docs/design/2026-10-26-hardcore.md "Tamper protection"):
   * `edited`, living in the save when its seal broke; `restored`, living in a save copied back over a newer one
   * (graves.ts). For good: no re-draft clears it, as Softcore's re-draft clears its save's (HOR-2926), since in Hardcore
   * the seal guards a life. It goes with her (a death, a restart), so a hero made afterwards is clean.
   */
  unranked?: 'edited' | 'restored';
}

/** What a retired hero had reached, put back as she's swapped in (HOR-2277): the class's fields, hers. */
export interface Reached {
  unlocked?: Exclude<Difficulty, 'normal'>;
  baalSlain?: Difficulty;
  terror?: TerrorRecord;
}

/** Why a hero was retired: the one-hero migration (HOR-2275), a restart at Akara or a swap (HOR-2277). */
export type RetiredWhy = 'migration' | 'restart' | 'swap';
const RETIRED_WHYS: readonly RetiredWhy[] = ['migration', 'restart', 'swap'];

/** A class's hero who isn't its hero now: kept in the save, never deleted, for Akara to swap back in (HOR-2240). */
export interface RetiredHero extends Hero {
  reached: Reached;
  why: RetiredWhy;
  /** A copy whose saved run plays out once (CONTINUE) before she retires for good: the migration's lower copies'. */
  playOut?: true;
}

/** Retired heroes a class keeps at most: past it the lowest is kept aside (never one playing out), never deleted. */
export const MAX_RETIRED = 32;

/** Whose a run is (HOR-2240): the class's hero's, or a retired copy's playing out her saved run (her place in Save.retired). */
export type Whose = 'hero' | number;

/** `cls`'s hero, or null for a new one. */
export function heroOf(save: Save, cls: ClassName): Hero | null {
  return save.heroes?.[cls] ?? null;
}

/** `cls`'s retired heroes, the furthest along first. */
export function retiredOf(save: Save, cls: ClassName): RetiredHero[] {
  return save.retired?.[cls] ?? [];
}

/** The record a run of `whose` keeps: the hero's, or a retired copy's. */
function recordOf(save: Save, cls: ClassName, whose: Whose): Hero | null {
  return whose === 'hero' ? heroOf(save, cls) : (retiredOf(save, cls)[whose] ?? null);
}

/** `cls`'s hero record, made if she has none yet. */
function ownHero(save: Save, cls: ClassName): Hero {
  const hero = heroOf(save, cls) ?? {};
  save.heroes = { ...save.heroes, [cls]: hero };
  return hero;
}

/** `cls`'s hero record goes once it holds nothing (a new hero's), and the field once no class has one. */
function tidyHero(save: Save, cls: ClassName) {
  const hero = heroOf(save, cls);
  if (hero && Object.keys(hero).length === 0) {
    const { [cls]: _, ...rest } = save.heroes!;
    save.heroes = rest;
  }
  if (save.heroes && Object.keys(save.heroes).length === 0) delete save.heroes;
}

/** A retired copy with nothing left to swap in (no bank and no run: a level-1 hero's) goes, and so do empty lists. */
function tidyRetired(save: Save, cls: ClassName) {
  const list = retiredOf(save, cls).filter((hero) => hero.kept || hero.run);
  if (list.length) save.retired = { ...save.retired, [cls]: list };
  else if (save.retired?.[cls]) {
    const { [cls]: _, ...rest } = save.retired;
    save.retired = rest;
  }
  if (save.retired && Object.keys(save.retired).length === 0) delete save.retired;
}

/** `cls`'s saved run, which CONTINUE resumes: her hero's (or with `whose` a copy playing out hers); null with none. */
export function savedRun(save: Save, cls: ClassName, whose: Whose = 'hero'): SavedRun | null {
  return recordOf(save, cls, whose)?.run ?? null;
}

/** The run is saved for its hero (or the copy playing out hers), in place of the one she had. */
export function keepRun(save: Save, run: SavedRun, whose: Whose = 'hero') {
  if (whose === 'hero') ownHero(save, run.cls).run = run;
  else {
    const copy = retiredOf(save, run.cls)[whose];
    if (copy) copy.run = run;
  }
}

/**
 * `cls`'s saved run is gone (a new run, its death, Baal slain). A retired copy's that played out (HOR-2240): she retires
 * for good as she stands, her bank hers, or goes with nothing left of her.
 */
export function dropRun(save: Save, cls: ClassName, whose: Whose = 'hero') {
  const record = recordOf(save, cls, whose);
  if (!record) return;
  delete record.run;
  if (whose === 'hero') return tidyHero(save, cls);
  delete (record as RetiredHero).playOut;
  tidyRetired(save, cls);
}

/**
 * Akara ends `cls`'s hero's saved run on her second click, before she restarts or swaps (HOR-2387), as a waypoint's new
 * start ends it (Game.startClass, runSave.ts started): a tier run's hero is banked as it stands first (bankSavedRun,
 * HOR-2607), then its end costs a tier death's (terror.ts tierLost: the tier open down one, a tenth of a level's
 * experience); a Normal, Nightmare or Hell run's levels go with it (HOR-7682). Nothing is left to carry her old build
 * back over it (HOR-2241). A retired copy's run playing out isn't hers. Whether one ended.
 */
export function endHeroRun(save: Save, cls: ClassName): boolean {
  if (!savedRun(save, cls)) return false;
  bankSavedRun(save, cls);
  tierLost(save, cls);
  dropRun(save, cls);
  return true;
}

/** `cls`'s hero as her last bank kept her (or with `whose` a copy playing out her run); null with none (level 1). */
export function keptHero(save: Save, cls: ClassName, whose: Whose = 'hero'): SavedRun | null {
  return recordOf(save, cls, whose)?.kept ?? null;
}

/** Whether a saved run's hero stands further along than her bank: the higher level, then the more experience. */
export const standsFurther = (kept: SavedRun, run: SavedRun) => run.run.level > kept.run.level || (run.run.level === kept.run.level && run.run.xp > kept.run.xp);

/**
 * `cls`'s hero as she stands (HOR-2607): her saved run's hero, as its act began, banked over her bank (resume.ts
 * bankAsStands) where she stands further along there (standsFurther); else her bank as it is. Null with no bank. What
 * the training ground (HOR-3185) takes her as, ending nothing.
 */
export function standingHero(save: Save, cls: ClassName): SavedRun | null {
  const hero = heroOf(save, cls);
  const kept = hero?.kept;
  const run = hero?.run;
  if (!kept) return null;
  return run && standsFurther(kept, run) ? bankAsStands(kept, run) : kept;
}

/**
 * `cls`'s hero's bank as ending her saved run leaves it: a tier run's hero as she stands (standingHero, HOR-2607: two
 * players lost about ten levels going back to Hell from a saved tier run). A Normal, Nightmare or Hell run's end leaves
 * her bank as it is (HOR-7682, the owner's rule of 11 Nov): its levels go, as a death's do, so a death there always
 * sends her back to her last Baal; banked as it stood, Save and Exit then any waypoint row kept them. Null with no bank:
 * before her first Baal a new start is a new climb. What the waypoint's rows and Akara's lines name her level by.
 */
export function standingBank(save: Save, cls: ClassName): SavedRun | null {
  const hero = heroOf(save, cls);
  // A run of The Siege's too (HOR-8155): all it picked up stays hers, as its death keeps it.
  return hero?.run?.run.terror !== undefined || hero?.run?.run.siege ? standingHero(save, cls) : (hero?.kept ?? null);
}

/**
 * The level ending `run` by a new start sends the hero back to (HOR-7682), said on the waypoint's second click: with no
 * bank (`bank` null: a first climb, before her first Baal) 1; a Normal, Nightmare or Hell run that stands above her bank,
 * the bank's. Null where its end costs no level: a tier run, banked as it stands (HOR-2607), or a run no higher.
 */
export function runEndBack(run: SavedRun, bank: SavedRun | null): number | null {
  if (run.run.terror !== undefined || run.run.siege) return null;
  if (!bank) return 1;
  return run.run.level > bank.run.level ? bank.run.level : null;
}

/**
 * The re-draft the training ground (HOR-3185) asks before it takes `cls`'s hero as she stands (HOR-5311): 'bank' when
 * it stands her bank (standingHero) and Akara's re-draft or a Token left its picks owed, 'run' when it stands her saved
 * run and that owes them; null when nothing's owed. Any other start drafts them first too (Game.takeWaypoint); the
 * training ground skipped it, and a hero reset since her last tier stood among the dummies with no skill.
 */
export function trainingRedraft(save: Save, cls: ClassName): 'bank' | 'run' | null {
  const kept = keptHero(save, cls);
  const stands = standingHero(save, cls);
  if (!kept || !stands) return null;
  if (stands === kept) return kept.run.redraft ? 'bank' : null;
  return savedRun(save, cls)?.run.redraft ? 'run' : null;
}

/**
 * A new start ends `cls`'s hero's saved run (a waypoint row, a tier's offer or replay, Akara's start over or swap): a
 * tier run's hero is banked as it stands first (standingBank, HOR-2607), so the start takes her at her level and build.
 * Two players lost about ten levels going back to Hell from a saved tier run (HOR-2607, HOR-2658): every start read her
 * bank as her last tier clear left it. A Normal, Nightmare or Hell run isn't (HOR-7682): its end costs its levels, as a
 * death there does. What a tier run's end costs beyond that is its caller's: a tier death's (terror.ts tierLost). The
 * run itself stays for its caller to replace or drop. Whether she was banked; the caller writes the save.
 */
export function bankSavedRun(save: Save, cls: ClassName): boolean {
  const stands = standingBank(save, cls);
  if (!stands || stands === keptHero(save, cls)) return false;
  const hero = ownHero(save, cls);
  noteTomes(hero, stands);
  hero.kept = stands;
  return true;
}

/**
 * The Tomes `hero`'s bank stands at into her mark (Hero.tomes, HOR-3213), as `next` is about to replace it: only where
 * `next` stands at fewer, so a bank that goes on keeps no mark.
 */
function noteTomes(hero: Hero, next: SavedRun) {
  const at = Math.max(hero.tomes ?? 0, hero.kept ? tomesAt(hero.kept) : 0);
  if (at > tomesAt(next)) hero.tomes = at;
}

/**
 * The last boss has fallen (HOR-2240, win.ts): Baal on any difficulty, or a tier's. She is banked as she stands
 * (`snapshot`, resume.ts takeSnapshot), always: she is the class's only hero, so there's no one else to weigh her
 * against (HOR-2231's rule weighed copies). A copy playing out her run (`whose`) banks her own.
 */
export function bankHero(save: Save, snapshot: SavedRun, whose: Whose = 'hero') {
  const record = whose === 'hero' ? ownHero(save, snapshot.cls) : retiredOf(save, snapshot.cls)[whose];
  if (!record) return;
  // What her bank had reached stays hers (HOR-3213): a replay's Baal on a lower difficulty banks her there.
  noteTomes(record, snapshot);
  record.kept = snapshot;
}

/** The difficulty after the one a bank was kept on, or past Hell the Terror tiers (the start her slots are drawn for). */
export type SnapshotStart = 'nightmare' | 'hell' | 'terror';
const SNAPSHOT_STARTS: readonly SnapshotStart[] = ['nightmare', 'hell', 'terror'];

/** The start a hero banked as she stands in `snapshot` goes on to: the difficulty past hers, or past Hell the Terror tiers. */
export const snapshotSlot = (snapshot: SavedRun): SnapshotStart => (nextDifficulty(snapshot.difficulty) as Exclude<Difficulty, 'normal'> | null) ?? 'terror';

/**
 * What a re-draft of the hero costs once her free ones are taken (HOR-1127; the user's rule of 22 Oct, HOR-2277): the
 * first paid one RESET_PRICE_FIRST gold, each after it RESET_PRICE_STEP more, up to RESET_PRICE_CAP and that from then
 * on: 1,000, 2,000 … 20,000, 20,000... Low to start, as a re-draft is no stronger; rising, so it's a choice. The cap
 * was 5,000 till the user's word of 25 Oct (HOR-3213: "increase reroll cost up to 20k gold").
 */
export const RESET_PRICE_FIRST = 1000;
export const RESET_PRICE_STEP = 1000;
export const RESET_PRICE_CAP = 20_000;

/** The price of `cls`'s next paid re-draft, by those she has paid (`Save.paidResets`): resetHero takes it. */
export function resetPrice(save: Save, cls: ClassName): number {
  return Math.min(RESET_PRICE_FIRST + (save.paidResets?.[cls] ?? 0) * RESET_PRICE_STEP, RESET_PRICE_CAP);
}

/**
 * The free reset `cls`'s hero has left (HOR-1127, HOR-2240): one for each difficulty she has beaten (Nightmare open,
 * Hell open, the tiers open), as D2's Akara gives one a difficulty, less those taken (`Save.resets`, those a version 9
 * save took for its kept heroes counted as the one hero's). Null with none left.
 */
export function freeReset(save: Save, cls: ClassName): SnapshotStart | null {
  return SNAPSHOT_STARTS.find((start) => startOpen(save, cls, start) && !save.resets?.[cls]?.includes(start)) ?? null;
}

/** What Akara's reset says of `cls`'s hero (HOR-1127): her bank's level, the levels she still owes a re-draft, her start. */
export function resetView(save: Save, cls: ClassName): { level: number; redraft: number; start: SnapshotStart } | null {
  const hero = keptHero(save, cls);
  return hero ? { level: hero.run.level, redraft: hero.run.redraft ?? 0, start: snapshotSlot(hero) } : null;
}

/**
 * Akara resets `cls`'s hero (HOR-1127, resume.ts resetSnapshot): a free reset she has left, else for resetPrice's gold
 * of the bank's, counted (`Save.paidResets`) so the next costs more; for nothing, either kept, while she holds more stat
 * points than D2 gives (pointsOver, HOR-3128). 'free' or 'paid' once done; null with no bank (no
 * Baal yet: nothing to re-draft) or too little gold.
 * Her saved run is reset too, at its own level, its picks owed as her bank's are (HOR-2387, the user: "the point is to
 * be able to respec always"): the camp stands it, Game.redraftKept re-drafts it there and then, and CONTINUE plays the
 * new build, so nothing carries her old one back over the re-draft (HOR-2241, where a reset was refused while a run was
 * saved, and players who didn't know they had one could only die to clear it). Her bank re-drafts its own owed picks
 * before a run next starts from it, unless the run's next Baal banks her over it first. Charged once. A retired copy's
 * run playing out isn't hers: untouched.
 * Cain's Tomes and Books go back to be chosen again too (HOR-3213, redraftAll), as D2's Akara resets the quests' points
 * with the rest: the caller has him hand them over (Game.cainHandOver).
 */
export function resetHero(save: Save, cls: ClassName): 'free' | 'paid' | null {
  const hero = keptHero(save, cls);
  const kit = kitFor(cls);
  if (!hero || !kit) return null;
  const charged = chargeReset(save, cls);
  if (!charged) return null;
  // A reset from this version on is the fixed re-draft's (HOR-2066), with its evolutions (HOR-2302): no free one back for it.
  save.redraftsRepaired = true;
  save.redraftEvolutionsRepaired = true;
  redraftAll(save, cls, kit, hero, true);
  return charged;
}

/**
 * Akara's price for a reset of `cls`'s hero, taken (HOR-1127; shared by the re-draft, resetHero, and the stats-only
 * reset, resetHeroStats, HOR-8314): a free reset she has left, else resetPrice's gold, counted (`Save.paidResets`) so
 * the next costs more; nothing while she holds more stat points than D2 gives (pointsOver, HOR-3128), her free resets
 * kept. 'free' or 'paid' once taken; null, nothing taken, with too little gold.
 */
function chargeReset(save: Save, cls: ClassName): 'free' | 'paid' | null {
  // A hero over D2's stat points (pointsOver) is reset for nothing, her free resets kept: an older build gave them.
  const over = pointsOver(save, cls);
  const free = over ? null : freeReset(save, cls);
  const price = resetPrice(save, cls);
  if (!over && !free && save.gold < price) return null;
  if (over) {
    // Nothing taken: she owes no free reset and no gold for an older build's points.
  } else if (free) save.resets = { ...save.resets, [cls]: [...(save.resets?.[cls] ?? []), free] };
  else {
    save.gold -= price;
    save.paidResets = { ...save.paidResets, [cls]: (save.paidResets?.[cls] ?? 0) + 1 };
  }
  return over || free ? 'free' : 'paid';
}

/**
 * Whether Akara's stats-only reset has anything to give `cls`'s hero back (HOR-8314): a stat point placed on her bank
 * or her saved run (resume.ts placedPoints), or a Lam Esen's Tome read (cainRewards.ts tomesRead). False with no bank:
 * before her first Baal, as the re-draft, nothing is offered.
 */
export function statsToReset(save: Save, cls: ClassName): boolean {
  const kept = keptHero(save, cls);
  if (!kept) return false;
  const run = savedRun(save, cls);
  return placedPoints(kept) > 0 || (!!run && placedPoints(run) > 0) || tomesRead(save, cls) > 0;
}

/**
 * Akara's stats-only reset (HOR-8314, a suggestion on Discord, the owner's yes, 19 Nov): every stat point `cls`'s hero placed comes back to spend again, on her bank and her saved run
 * both, as her re-draft gives them back (resume.ts resetStats), and Lam Esen's Tomes go back to Cain to be read again
 * (cainRewards.ts returnChoices, 'tome' alone: the caller has him hand them over). Her skills, passives, +1s to a
 * tree, evolutions, levels, gear, Charsi's ranks and Cain's Books stay. Each within what a legit hero of hers holds
 * (legitMost). At the re-draft's price, its free resets and its rising gold the same (chargeReset). 'free' or 'paid'
 * once done; null with no bank, nothing to give back (statsToReset) or too little gold, nothing changed.
 */
export function resetHeroStats(save: Save, cls: ClassName): 'free' | 'paid' | null {
  const hero = keptHero(save, cls);
  const kit = kitFor(cls);
  if (!hero || !kit || !statsToReset(save, cls)) return null;
  const charged = chargeReset(save, cls);
  if (!charged) return null;
  ownHero(save, cls).kept = resetStats(hero, legitMost(save, kit, hero));
  const saved = savedRun(save, cls);
  if (saved) keepRun(save, resetStats(saved, legitMost(save, kit, saved)));
  returnChoices(save, cls, ['tome']);
  return charged;
}

/**
 * The reset every re-draft is (Akara's, resetHero, and a Token of Absolution's, absolve and absolveInRun; HOR-3213):
 * `bank` reset (resume.ts resetSnapshot), with her saved run too where `run` says so, each as a legit hero of hers
 * (HOR-2926, legitMost): a hero past D2's stat points, or an edited one, comes out one the leaderboard takes. And
 * Cain's Tomes' and Books' choices back to him, owed, to choose again (cainRewards.ts returnChoices).
 */
function redraftAll(save: Save, cls: ClassName, kit: Kit, bank: SavedRun, run: boolean) {
  ownHero(save, cls).kept = resetSnapshot(bank, kit, legitMost(save, kit, bank));
  const saved = run ? savedRun(save, cls) : null;
  if (saved) keepRun(save, resetSnapshot(saved, kit, legitMost(save, kit, saved)));
  returnChoices(save, cls);
}

/**
 * A Token of Absolution used in the camp (HOR-3213): the same re-draft as Akara's (resetHero), her bank and her saved
 * run reset and Cain's Tomes and Books given back, for no gold and none of her free resets, as D2's Token is a full
 * respec. The Token is spent (cainRewards.ts useQuestItem: its quest marked used, the item gone) and Cain hands the
 * Tomes and Books over as far as there's room. The caller re-draws her where she stands (Game.redraftKept). Null, the
 * Token kept, with no bank (no Baal yet: nothing to re-draft) or a Token that isn't hers to use (a copy, useQuestItem's
 * refusal returned).
 */
export function absolve(save: Save, cls: ClassName, token: Item): QuestUse | null {
  const hero = keptHero(save, cls);
  const kit = kitFor(cls);
  if (!hero || !kit) return null;
  const use = useQuestItem(save, cls, token);
  if (use.kind !== 'used') return use;
  redraftAll(save, cls, kit, hero, true);
  return use;
}

/**
 * A Token of Absolution used in a run of the hero's (HOR-3213), `host` the run and `saver` its saved run: the Token
 * spent and Cain's Tomes and Books given back; her bank reset as Akara's re-draft resets it, its picks owed for the
 * re-draft before a run next starts from it (Game.redraftKept), so a death in this run never hands her old build back;
 * the act's start her saved run keeps reset too (runSave.ts redrafted), so Save and Exit or a closed tab never carries
 * it back either; and the run's own build reset where she stands (resume.ts resetRun). Each within what a legit hero of
 * hers holds there (legitMost). `owed`: the picks the run re-drafts now (Game.redraftLive), its own owed `redraft`
 * among them, so the caller's run counter of them goes to nothing; the caller checkpoints the run and writes the save.
 * Null with no bank (no Baal yet: as Akara, nothing to re-draft), the Token kept; a Token that isn't hers to use comes
 * back as useQuestItem's refusal, nothing changed.
 */
export function absolveInRun(save: Save, cls: ClassName, token: Item, host: RunHost, saver: Pick<RunSaver, 'redrafted'>): { use: QuestUse; owed: number } | null {
  const hero = keptHero(save, cls);
  const kit = kitFor(cls);
  if (!hero || !kit) return null;
  const use = useQuestItem(save, cls, token);
  if (use.kind !== 'used') return { use, owed: 0 };
  // Her saved run is this run's act start as last checkpointed: reset with it, as the saver's own (redrafted).
  redraftAll(save, cls, kit, hero, true);
  saver.redrafted(kit, (start) => legitMost(save, kit, start));
  return { use, owed: resetRun(host, kit, legitMost(save, kit, captureRun(host))) };
}

/**
 * Whether `cls`'s hero (her bank or her saved run) holds more stat points than D2 gives at her level and the grace's
 * 20, the leaderboard's `points` rule (leaderboard/rules.ts legitStatPoints, saveCheck.ts standing): none of today's play gives them, so
 * they're an older build's (before HOR-1487's chest cap; 20261024.2's level-ups and a new difficulty's slot cards past
 * it, HOR-2972). Akara's re-draft, which brings her within it, is free for her then, and takes none of her free resets
 * (resetHero, HOR-3128): a Paladin who had used his free one was told "Stat points over" with only a paid one to clear it.
 */
export function pointsOver(save: Save, cls: ClassName): boolean {
  return [keptHero(save, cls), savedRun(save, cls)].some((hero) => !!hero && statPoints(hero.build) > legitStatPoints(hero.run.level));
}

/**
 * What a legit hero holds as `hero` stands (HOR-2926), which Akara's re-draft gives back and no more (resume.ts
 * resetSnapshot). Her stat points: D2's for her level, the chests' cap (upgrades.ts reachedStatPoints), Lam Esen's Tome
 * counted for each difficulty she has reached, where she is or the furthest she has opened, so a Hell hero replaying
 * Normal keeps Hell's; Charsi's ranks and Cain's gifts are outside her build and stay. Her picks: the most a build in
 * Hell's slots holds at level 99 (redraftRoom), every skill and passive at its max, which no legit hero's pass.
 */
export function legitMost(save: Save, kit: Kit, hero: SavedRun): { points: number; picks: number } {
  const full = Object.assign(newBuild(kit, 'hell'), { level: MAX_LEVEL });
  const points = reachedStatPoints(hero.run.level, hero.difficulty, hero.act - 1, hero.run.terror !== undefined, tomesReached(save, kit.id, hero));
  return { points, picks: redraftRoom(full) };
}

/**
 * Lam Esen's Tomes `cls` has reached on her save: one for each difficulty she has opened past (Nightmare open, Normal's),
 * all three once the Terror tiers are, and the furthest difficulty's own once her bank or her saved run stands past its
 * Act III's start (tomesAt, HOR-3128); for `stands` (legitMost), her record itself and the bank it went on from. legitMost's and a run's stat points stop at D2's for them (upgrades.ts
 * reachedStatPoints, HOR-2988). Counting only the difficulties opened past, a hero banked as she stood in Nightmare's
 * Act IV (bankSavedRun) and replaying it from Act I held Nightmare's Tome's five, and Akara's re-draft took them back.
 */
export function tomesReached(save: Save, cls: ClassName, stands?: SavedRun) {
  if (terrorOf(save, cls)) return DIFFICULTIES.length;
  const kept = keptHero(save, cls);
  const opened = DIFFICULTIES.indexOf(unlockedDifficulties(save, cls).at(-1) ?? 'normal');
  // `stands` alone (legitMost's), and her bank, which her saved run went on from: not her run's for her bank, which
  // never stood there. Else (a run's start) her bank and her saved run, whichever it starts from. And what a bank of
  // hers had reached before another replaced it (Hero.tomes, HOR-3213).
  const records = stands ? [stands, ...(kept && kept !== stands ? [kept] : [])] : [kept, savedRun(save, cls)];
  return Math.max(opened, heroOf(save, cls)?.tomes ?? 0, ...records.map((hero) => (hero ? tomesAt(hero) : 0)));
}

/**
 * Lam Esen's Tomes a hero holds where `stands` stands (upgrades.ts d2StatPoints): each difficulty's below hers, and her
 * own from its Act III (a tier's: Hell's, all three).
 */
const tomesAt = (stands: SavedRun) => DIFFICULTIES.indexOf(stands.difficulty) + (stands.run.terror !== undefined || stands.act - 1 >= 2 ? 1 : 0);

/** The hero's re-draft (Game.redraftKept) written back to her bank (HOR-1127). */
export function keepRedraft(save: Save, cls: ClassName, hero: SavedRun) {
  ownHero(save, cls).kept = hero;
}

/**
 * Up to `n` of `cls`'s hero's unspent stat points put on `attribute` in the camp (HOR-2900): Akara's re-draft gives her
 * attribute picks back as points, and the camp stood her with them and no "+", so they read as lost. On the hero the
 * camp stands (campSelf: her saved run, else her bank), and on her bank too as far as it has them, as Akara gave both
 * back: a start that banks her as she stands, or her run's death, doesn't hand them back to place again. How many.
 */
export function spendCampPoints(save: Save, cls: ClassName, attribute: Attribute, n: number): number {
  const self = campSelf(save, cls);
  const hero = heroOf(save, cls);
  if (!self || !hero) return 0;
  const [placed, put] = placePoints(self, attribute, n);
  if (put === 0) return 0;
  if (self === hero.run) {
    keepRun(save, placed);
    if (hero.kept) hero.kept = placePoints(hero.kept, attribute, put)[0];
  } else hero.kept = placed;
  return put;
}

/** `hero` with up to `n` of her unspent stat points on `attribute`, as upgrades.ts spendPoints puts them, and how many. */
export function placePoints(hero: SavedRun, attribute: Attribute, n: number): [SavedRun, number] {
  const put = Math.max(0, Math.min(n, hero.build.unspent ?? 0));
  if (put === 0) return [hero, 0];
  const { unspent, ...build } = hero.build;
  const left = (unspent ?? 0) - put;
  const attributes = { ...build.attributes, [attribute]: build.attributes[attribute] + put };
  const history = [...build.history, ...Array.from({ length: put }, () => `point:${attribute}`)];
  return [{ ...hero, build: { ...build, attributes, history, ...(left > 0 && { unspent: left }) } }, put];
}

/** The difficulty a hero bound for `start` plays: Nightmare's or Hell's, and the Terror tiers' Hell. */
export const startDifficulty = (start: SnapshotStart): Difficulty => (start === 'terror' ? 'hell' : start);

/**
 * The build a hero's re-draft draws on (HOR-1127, Game.redraftKept): her saved one at her level, in her start's slots
 * (HOR-2066: Nightmare's 8 and 8 for a hero banked at Normal's Baal, whose saved build has Normal's 6, as her run
 * there would have them, restoreRun), with a new run's Reroll, Skip and Banish (newBuild's two of each and Charsi's
 * ranks, applyRunPowerUps), as its screens are a fresh draft, as D2's Token of Absolution gives the whole choice
 * back: not what her last run left (HOR-1561). What she spends of them holds for that re-draft alone, as its banishes
 * do (resume.ts redraftWritten).
 */
export function redraftBuild(save: Save, kit: Kit, hero: SavedRun, start: SnapshotStart | Difficulty): Build {
  const build = newBuild(kit, 'normal');
  applyBuild(build, hero.build);
  build.level = hero.run.level;
  // A saved run re-drafts in its own difficulty's slots (HOR-2387): `start` is the difficulty it plays.
  const least = difficultySlots(start === 'terror' ? 'hell' : start);
  if (skillSlots(build) < least) build.slots = least;
  const fresh = newBuild(kit, 'normal');
  applyRunPowerUps(save, fresh);
  return Object.assign(build, { rerolls: fresh.rerolls, skips: fresh.skips, banishes: fresh.banishes });
}

/**
 * What a re-draft of `cls`'s hero works on (Game.redraftKept), null with no bank (no Baal yet: nothing to re-draft):
 * with `onRun` and a run of hers saved, that run, in its own difficulty's slots (HOR-2387); else her bank, in the slots
 * of the difficulty she plays next: `bound`'s, the start the waypoint is taking her to (Terror's Hell), else her bank's
 * next start as far as it's open (HOR-2066). A Nightmare run banked as it stood (bankAsStands) holds Nightmare with
 * Nightmare's Baal still alive: its next start, Hell, gave a Nightmare start's re-draft Hell's 10 slots and 10 (HOR-4717).
 */
export function redraftTarget(save: Save, cls: ClassName, onRun: boolean, bound?: Difficulty): { hero: SavedRun; onRun: boolean; playing: Difficulty } | null {
  const bank = keptHero(save, cls);
  if (!bank) return null;
  const run = onRun ? savedRun(save, cls) : null;
  if (run) return { hero: run, onRun: true, playing: run.difficulty };
  const next = startDifficulty(snapshotSlot(bank));
  return { hero: bank, onRun: false, playing: bound ?? (unlockedDifficulties(save, cls).includes(next) ? next : bank.difficulty) };
}

/** A version 9 save's kept heroes (HOR-465), by class and start: what the migration reads them into (HOR-2275). */
type Snapshots = Partial<Record<ClassName, Partial<Record<SnapshotStart, SavedRun>>>>;
/** A version 9 save's saved runs (HOR-314), by class. */
type Runs = Partial<Record<ClassName, SavedRun>>;

/**
 * Kept heroes Akara reset before HOR-2066 were re-drafted wrongly: a hero kept at Normal's Baal in Normal's 6 and 6
 * slots, not Nightmare's 8 and 8, and every hero handed the evolutions of whatever her re-draft maxed beside its
 * catalyst (Fist of the Heavens, Fend), which she could never take off. Those HOR-2066's builds (20261022.1 and .2)
 * re-drafted had no evolution at all, and went into Terror without one until chests came (HOR-2302). Each one whose
 * free reset is taken gets it back, once a save for each (`redraftsRepaired`, `redraftEvolutionsRepaired`), to
 * re-draft as she should have been, as HOR-1405 gave back the bricked heroes' (repairKeptBanished). Read off a version
 * 9 save's kept heroes (`snapshots`), before the migration folds them into one. A version 10 save (`snapshots` null)
 * was re-drafted by builds before HOR-2302 alone, its one hero each class's: every free reset it took comes back. True
 * when it changed the save (to write it back, so it's done once).
 */
export function repairRedrafts(save: Save, snapshots: Snapshots | null): boolean {
  const resets = save.resets;
  // None taken: nothing to give back, and a reset from here on is this version's (resetHero marks it).
  if ((save.redraftsRepaired && save.redraftEvolutionsRepaired) || !resets) return false;
  save.redraftsRepaired = true;
  save.redraftEvolutionsRepaired = true;
  for (const cls of CLASSES) {
    const left = snapshots ? (resets[cls] ?? []).filter((start) => !snapshots[cls]?.[start]) : [];
    if (left.length) resets[cls] = left;
    else delete resets[cls];
  }
  if (Object.keys(resets).length === 0) delete save.resets;
  return true;
}

/**
 * Kept heroes from before HOR-1405 carry the cards their runs banished, which Akara's reset kept: her re-draft never
 * offered them, so a level-99 Assassin who reset for the kicks she'd banished was re-drafted around them for good. A
 * kept hero holds none now (resume.ts takeSnapshot, resetSnapshot, Game.redraftKept; a re-draft's banished evolution
 * since HOR-4139, never in a version 9 save), so any she carries are from
 * then: they go, and a hero already reset with them gets her free reset back, to re-draft with every card open. Read
 * off a version 9 save's kept heroes, before the migration. True when it changed the save.
 */
export function repairKeptBanished(save: Save, snapshots: Snapshots): boolean {
  let changed = false;
  for (const cls of CLASSES) {
    const kept = snapshots[cls];
    if (!kept) continue;
    for (const start of SNAPSHOT_STARTS) {
      const hero = kept[start];
      if (!hero || hero.build.banished.length === 0) continue;
      kept[start] = { ...hero, build: { ...hero.build, banished: [] } };
      changed = true;
      const taken = save.resets?.[cls];
      if (!taken?.includes(start)) continue;
      const left = taken.filter((s) => s !== start);
      const { [cls]: _, ...others } = save.resets!;
      save.resets = left.length ? { ...others, [cls]: left } : others;
      if (Object.keys(save.resets).length === 0) delete save.resets;
    }
  }
  return changed;
}

/** The paid re-drafts, from a save: a whole count above 0 for a known class; anything else is dropped. */
/** The Codex's bad-luck count as a save may hold it: a whole number of runs, 0 or more. */
const isDryCount = (raw: unknown): raw is number => typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < 1e6;

function readPaidResets(raw: unknown): Save['paidResets'] {
  if (!isRecord(raw)) return undefined;
  const paid: NonNullable<Save['paidResets']> = {};
  for (const cls of CLASSES) {
    const count = raw[cls];
    if (typeof count === 'number' && Number.isInteger(count) && count > 0) paid[cls] = count;
  }
  return Object.keys(paid).length ? paid : undefined;
}

/** The free resets taken, from a save: known classes and starts, each once; anything else is dropped. */
function readResets(raw: unknown): Save['resets'] {
  if (!isRecord(raw)) return undefined;
  const resets: NonNullable<Save['resets']> = {};
  for (const cls of CLASSES) {
    const starts = raw[cls];
    if (!Array.isArray(starts)) continue;
    const kept = SNAPSHOT_STARTS.filter((start) => starts.includes(start));
    if (kept.length) resets[cls] = kept;
  }
  return Object.keys(resets).length ? resets : undefined;
}

/**
 * The hero a class stands as between runs (HOR-1132, HOR-1428): her run under way, else her bank; null for a new hero,
 * at level 1. The camp's ring names her by it, and the camp's hero is her.
 */
export function campSelf(save: Save, cls: ClassName): SavedRun | null {
  const hero = heroOf(save, cls);
  const self = hero?.run ?? hero?.kept ?? null;
  return self && self.run.level > 1 ? self : null;
}

/**
 * The level `cls`'s hero plays her next run at (HOR-2113): the camp's hero's (campSelf), or a new hero's 1. One level
 * for the class's one hireling (HOR-2245).
 */
export function nextHeroLevel(save: Save, cls: ClassName) {
  return campSelf(save, cls)?.run.level ?? 1;
}

/**
 * The level `cls`'s mercenary of `type` fights at next (HOR-2113), what Kashya's prices and the camp's portrait go by:
 * the hero's next (nextHeroLevel). Never under his type's hire level.
 */
export function nextMercLevel(save: Save, cls: ClassName, type: MercType) {
  return Math.max(HIRE_LEVEL[type], nextHeroLevel(save, cls));
}

/** The level a waypoint row starts `cls`'s hero at (HOR-2240): her bank's, as a new run starts from it; 1 with none. */
export const startLevel = (save: Save, cls: ClassName) => keptHero(save, cls)?.run.level ?? 1;

/** Whether `cls` has the start `start` open: a difficulty it has opened, or the Terror tiers (HOR-558). */
const startOpen = (save: Save, cls: ClassName, start: SnapshotStart) => (start === 'terror' ? !!terrorOf(save, cls) : unlockedDifficulties(save, cls).includes(start));

/**
 * The run a waypoint row on `d` starts `cls`'s hero as (HOR-2240): from her bank, with Charsi's Resurrects as any new
 * run has. On the difficulty past the one she banked on she goes on past Baal into it (`onward`, resume.ts
 * snapshotStart, as HOR-465's kept hero did); on any other she has open, into its Act I (resume.ts replayStart). Null
 * with no bank (a new hero at level 1: a fresh start) or on a difficulty she hasn't open.
 */
export function heroStart(save: Save, cls: ClassName, d: Difficulty): { run: SavedRun; onward: boolean } | null {
  const kept = keptHero(save, cls);
  if (!kept || !unlockedDifficulties(save, cls).includes(d)) return null;
  const revives = charsiRevives(save);
  if (nextDifficulty(kept.difficulty) === d) return { run: snapshotStart(kept, revives), onward: true };
  return { run: replayStart(kept, d, revives), onward: false };
}

/** Whether `cls`'s saved run makes sense in `save`: a tier run (HOR-558) at a tier the class has open, on Hell as a continued run. */
function runFits(save: Save, cls: ClassName, run: SavedRun) {
  return unlockedDifficulties(save, cls).includes(run.difficulty) && run.hero.revives <= charsiRevives(save) && tierRunFits(save, cls, run);
}

// ——— Reading the heroes ———

/** The aside keys (saveTrouble.ts setAside) of a hero's saved run, her bank, a version 9 kept hero and a retired copy. */
const runAside = (cls: ClassName) => `unreadable/run/${cls}`;
const keptAside = (cls: ClassName) => `unreadable/kept/${cls}`;
const snapshotAside = (cls: ClassName, start: SnapshotStart) => `unreadable/snapshot/${cls}/${start}`;
const retiredAside = (cls: ClassName, n: number) => `unreadable/retired/${cls}/${n}`;
const HERO_KEYS = ['kept', 'run', 'glow', 'best', 'tomes', 'unranked'];
const RETIRED_KEYS = [...HERO_KEYS, 'reached', 'why', 'playOut'];

/**
 * A hero's fields from a save but her bank and run: `glow` true alone, `best` a tier, `tomes` 1-3 of Lam Esen's Tomes.
 * An imported one (`strict`) is null for anything else; a stored one drops only the mark that makes no sense, so the
 * hero herself (her bank and her run) is never dropped over it.
 */
function readHeroMarks(raw: Record<string, unknown>, strict: boolean): Pick<Hero, 'glow' | 'best' | 'tomes' | 'unranked'> | null {
  const { glow, best, tomes, unranked } = raw;
  const glowOk = glow === undefined || glow === true;
  const bestOk = best === undefined || (Number.isInteger(best) && (best as number) >= 0 && (best as number) <= MAX_TIER);
  const tomesOk = tomes === undefined || (Number.isInteger(tomes) && (tomes as number) >= 1 && (tomes as number) <= DIFFICULTIES.length);
  // Hardcore's mark (HOR-3539): one that makes no sense is still a mark, so it's never lost by being mangled.
  const unrankedOk = unranked === undefined || unranked === 'edited' || unranked === 'restored';
  if (strict && (!glowOk || !bestOk || !tomesOk || !unrankedOk)) return null;
  return {
    ...(glowOk && glow && { glow }),
    ...(bestOk && best !== undefined && { best: best as number }),
    ...(tomesOk && tomes !== undefined && { tomes: tomes as number }),
    ...(unranked !== undefined && { unranked: unrankedOk ? (unranked as Hero['unranked']) : 'edited' }),
  };
}

/**
 * The heroes from a version 10 save, onto `save` (whose difficulties, ranks and Terror tiers are in already): by known
 * class, each a record of the fields a hero has, her bank one resume.ts readKept accepts and her run one readSavedRun
 * accepts that fits the class (runFits). A stored save keeps what makes sense, a bank or run this version can't read
 * kept aside for a version that can (HOR-591, recoverAside); an imported one (`strict`) leaves those behind (HOR-871)
 * and is refused over a key this version doesn't know.
 */
function readHeroes(save: Save, raw: unknown, strict: boolean): string | null {
  if (raw === undefined) return null;
  if (!isRecord(raw)) return strict ? NOT_A_SAVE : null;
  if (strict && !Object.keys(raw).every((key) => CLASSES.includes(key as ClassName))) return NOT_A_SAVE;
  const heroes: NonNullable<Save['heroes']> = {};
  for (const cls of CLASSES) {
    if (!Object.hasOwn(raw, cls)) continue;
    const entry = raw[cls];
    if (!isRecord(entry) || (strict && !Object.keys(entry).every((key) => HERO_KEYS.includes(key)))) {
      if (strict) return NOT_A_SAVE;
      continue;
    }
    const marks = readHeroMarks(entry, strict);
    if (!marks) {
      if (strict) return NOT_A_SAVE;
      continue;
    }
    const hero: Hero = { ...marks };
    if (entry.kept !== undefined) {
      const kept = readKept(entry.kept, cls, strict);
      if (kept) hero.kept = kept;
      else if (!strict) unreadableHero(cls, keptAside(cls), entry.kept);
    }
    if (entry.run !== undefined) {
      const run = readSavedRun(entry.run, cls);
      if (run && runFits(save, cls, run)) hero.run = run;
      else if (!strict) unreadableRun(cls, entry.run);
    }
    if (Object.keys(hero).length) heroes[cls] = hero;
  }
  if (Object.keys(heroes).length) save.heroes = heroes;
  return null;
}

/** A retired hero's `reached` from a save: an open difficulty past Normal, a Baal slain, a Terror record. Null for anything else. */
function readReached(raw: unknown, strict: boolean): Reached | null {
  if (!isRecord(raw) || (strict && !Object.keys(raw).every((key) => ['unlocked', 'baalSlain', 'terror'].includes(key)))) return null;
  const { unlocked, baalSlain, terror } = raw;
  if (unlocked !== undefined && unlocked !== 'nightmare' && unlocked !== 'hell') return null;
  if (baalSlain !== undefined && !isDifficulty(baalSlain)) return null;
  const record = terror === undefined ? undefined : readTerrorRecord(terror, strict);
  if (record === null) return null;
  return { ...(unlocked && { unlocked }), ...(baalSlain !== undefined && { baalSlain }), ...(record && { terror: record }) };
}

/**
 * The retired heroes from a version 10 save (HOR-2240), as strictly as the heroes: by known class, up to MAX_RETIRED a
 * class (a stored list's others kept aside), each her bank and run as a hero's are read, what she'd reached, why she retired, and whether her run plays out.
 * One this version can't read is kept aside whole (a stored save) or left behind (an imported one): never dropped.
 */
function readRetired(save: Save, raw: unknown, strict: boolean): string | null {
  if (raw === undefined) return null;
  if (!isRecord(raw)) return strict ? NOT_A_SAVE : null;
  if (strict && !Object.keys(raw).every((key) => CLASSES.includes(key as ClassName))) return NOT_A_SAVE;
  const retired: NonNullable<Save['retired']> = {};
  for (const cls of CLASSES) {
    if (!Object.hasOwn(raw, cls)) continue;
    const list = raw[cls];
    if (!Array.isArray(list) || (strict && list.length > MAX_RETIRED)) {
      if (strict) return NOT_A_SAVE;
      continue;
    }
    const heroes: RetiredHero[] = [];
    // A stored list longer than this version keeps (a later one's, which kept more) keeps its furthest MAX_RETIRED, the
    // rest kept aside untouched: never the whole list dropped over its length.
    list.slice(0, MAX_RETIRED * 4).forEach((entry, n) => {
      const hero = n < MAX_RETIRED ? readRetiredHero(save, cls, entry, strict) : null;
      if (hero) heroes.push(hero);
      else if (!strict) unreadableHero(cls, retiredAside(cls, n), entry, true);
    });
    if (heroes.length) retired[cls] = heroes;
  }
  if (Object.keys(retired).length) save.retired = retired;
  return null;
}

/** One retired hero from a save, or null for anything this version wouldn't have written. */
function readRetiredHero(save: Save, cls: ClassName, raw: unknown, strict: boolean): RetiredHero | null {
  if (!isRecord(raw) || (strict && !Object.keys(raw).every((key) => RETIRED_KEYS.includes(key)))) return null;
  const marks = readHeroMarks(raw, strict);
  const reached = readReached(raw.reached, strict);
  const why = raw.why as RetiredWhy;
  if (!marks || !reached || !RETIRED_WHYS.includes(why) || (raw.playOut !== undefined && raw.playOut !== true)) return null;
  const kept = raw.kept === undefined ? undefined : readKept(raw.kept, cls, strict);
  const run = raw.run === undefined ? undefined : readSavedRun(raw.run, cls);
  if (kept === null || run === null || (!kept && !run)) return null;
  // A run that plays out is played on the class's own difficulties and ladder, so it fits them; one waiting for a swap fits hers.
  const playOut = raw.playOut === true && !!run && runFits(save, cls, run);
  return { ...marks, ...(kept && { kept }), ...(run && { run }), reached, why, ...(playOut && { playOut: true as const }) };
}

/** A version 9 save's saved runs (HOR-314), read for the migration: by known class, each readSavedRun accepts that fits. */
function readRuns(save: Save, raw: unknown, strict: boolean): { error: string | null; runs: Runs } {
  const runs: Runs = {};
  if (raw === undefined) return { error: null, runs };
  if (!isRecord(raw)) return { error: strict ? NOT_A_SAVE : null, runs };
  if (strict && !Object.keys(raw).every((key) => CLASSES.includes(key as ClassName))) return { error: NOT_A_SAVE, runs };
  for (const cls of CLASSES) {
    const entry = raw[cls];
    if (entry === undefined) continue;
    const run = readSavedRun(entry, cls);
    if (run && runFits(save, cls, run)) runs[cls] = run;
    // An imported one is left behind, as another build of the game may have written it: the rest of the save still
    // comes over (HOR-871).
    else if (strict) continue;
    // A stored run this version won't start is kept aside, untouched, before the next write drops it (HOR-591).
    else unreadableRun(cls, entry);
  }
  return { error: null, runs };
}

/**
 * A version 9 save's kept heroes (HOR-465), read for the migration as strictly as the stash's tabs (HOR-405): by known
 * class only, each a record of the starts, each one resume.ts readSnapshot accepts. A
 * stored one this version can't read is kept aside (HOR-1089); an imported one is left behind (HOR-871), and an
 * imported save refused over a class or start key this version doesn't know.
 */
function readSnapshots(raw: unknown, strict: boolean): { error: string | null; snapshots: Snapshots } {
  const snapshots: Snapshots = {};
  if (raw === undefined) return { error: null, snapshots };
  const refused = { error: strict ? NOT_A_SAVE : null, snapshots };
  if (!isRecord(raw)) return refused;
  if (strict && !Object.keys(raw).every((key) => CLASSES.includes(key as ClassName))) return refused;
  for (const cls of CLASSES) {
    if (!Object.hasOwn(raw, cls)) continue;
    const entry = raw[cls];
    if (!isRecord(entry) || (strict && !Object.keys(entry).every((key) => SNAPSHOT_STARTS.includes(key as SnapshotStart)))) {
      if (strict) return refused;
      continue;
    }
    const kept: Partial<Record<SnapshotStart, SavedRun>> = {};
    for (const start of SNAPSHOT_STARTS) {
      if (!Object.hasOwn(entry, start)) continue;
      // Any the reader takes is a copy of the one hero (HOR-2240), whatever the class has open: her bank starts any row.
      const snapshot = readSnapshot(entry[start], cls, start, strict);
      if (snapshot) kept[start] = snapshot;
      else if (!strict) unreadableSnapshot(cls, start, entry[start]);
    }
    if (Object.keys(kept).length > 0) snapshots[cls] = kept;
  }
  return { error: null, snapshots };
}

// ——— The migration to one hero (HOR-2275) ———

/** A copy of a class's hero a version 9 save held: her saved run, or a kept hero for a start. */
export interface HeroCopy {
  hero: SavedRun;
  kind: 'run' | SnapshotStart;
}

/** How hard a copy's start is, for a tie: a tier's, Hell's, Nightmare's, Normal's (a saved run's is the difficulty it plays). */
const copyRank = (c: HeroCopy) => (c.kind === 'run' ? (c.hero.run.terror !== undefined ? 3 : DIFFICULTIES.indexOf(c.hero.difficulty)) : SNAPSHOT_STARTS.indexOf(c.kind) + 1);

/**
 * Whether copy `a` stands further along than `b` (HOR-2240, the user's rule): the higher level, then the more experience,
 * then the harder start; on a full tie the saved run, the copy being played.
 */
export function aheadOf(a: HeroCopy, b: HeroCopy): boolean {
  if (a.hero.run.level !== b.hero.run.level) return a.hero.run.level > b.hero.run.level;
  if (a.hero.run.xp !== b.hero.run.xp) return a.hero.run.xp > b.hero.run.xp;
  if (copyRank(a) !== copyRank(b)) return copyRank(a) > copyRank(b);
  return a.kind === 'run' && b.kind !== 'run';
}

const harder = (a: Difficulty | undefined, b: Difficulty) => (a === undefined || DIFFICULTIES.indexOf(b) > DIFFICULTIES.indexOf(a) ? b : a);

/** A class's ladder as a retired copy carries it: the same tiers and offers, none under way (she isn't playing). */
function ladderCopy(record: TerrorRecord): TerrorRecord {
  const { playing: _, left: __, ...rest } = JSON.parse(JSON.stringify(record)) as TerrorRecord;
  return rest;
}

/**
 * What a retired copy had reached, from her own copies (her bank and her run): the difficulty each opened, the Baal each
 * slew, and the class's ladder if one of them was the tiers'. Never past the class's own.
 */
function reachedBy(save: Save, cls: ClassName, copies: HeroCopy[]): Reached {
  let unlocked: Difficulty = 'normal';
  let slain: Difficulty | undefined;
  let tiers = false;
  for (const { hero, kind } of copies) {
    if (kind === 'run') {
      unlocked = harder(unlocked, hero.difficulty);
      const below = DIFFICULTIES[DIFFICULTIES.indexOf(hero.difficulty) - 1];
      if (below) slain = harder(slain, below);
      if (hero.run.terror !== undefined) {
        tiers = true;
        slain = 'hell';
      }
    } else {
      unlocked = harder(unlocked, startDifficulty(kind));
      slain = harder(slain, hero.difficulty);
      if (kind === 'terror') tiers = true;
    }
  }
  const record = terrorOf(save, cls);
  return {
    ...(unlocked !== 'normal' && { unlocked }),
    ...(slain && { baalSlain: slain }),
    ...(tiers && record && { terror: ladderCopy(record) }),
  };
}

/** The furthest of `copies`, or null with none. */
const furthest = (copies: HeroCopy[]) => copies.reduce<HeroCopy | null>((best, c) => (!best || aheadOf(c, best) ? c : best), null);

/**
 * The one-hero migration (HOR-2275, docs/design/2026-10-22-one-hero.md): each class's copies, from a version 9 save's
 * saved runs and kept heroes (and the hero already there, in a version 10 save an older version played over), folded
 * into one hero and the rest retired, never deleted.
 * - The hero is the copy furthest along (aheadOf).
 * - A saved run that is her goes on as her run, banked at the furthest kept hero who stands no further along than it:
 *   the copy it went on from, so a death sends her back where one would have before.
 * - A saved run of a lower copy is retired with its own bank found the same way, and plays out once (`playOut`): a tier
 *   one waits for a swap instead, as the ladder isn't hers to play now.
 * - Every other kept hero is retired, with what she had reached.
 * - A class that beat Hell's Baal before the tiers came has them open (HOR-955).
 * Classes that gained a retired hero owe the camp's note (Save.oneHeroNote). Returns whether any copy was retired.
 */
export function migrateHeroes(save: Save, runs: Runs, snapshots: Snapshots): boolean {
  let any = false;
  for (const cls of CLASSES) {
    const copies: HeroCopy[] = [];
    const run = runs[cls];
    if (run) copies.push({ hero: run, kind: 'run' });
    for (const start of SNAPSHOT_STARTS) {
      const kept = snapshots[cls]?.[start];
      if (kept) copies.push({ hero: kept, kind: start });
    }
    // A hero already there (a version 10 save an older version played over): her bank and run are copies too.
    const there = heroOf(save, cls);
    if (there?.kept) copies.push({ hero: there.kept, kind: snapshotSlot(there.kept) });
    if (there?.run) copies.push({ hero: there.run, kind: 'run' });
    const top = furthest(copies);
    if (!top) continue;
    // A class that beat Hell's Baal before the tiers came has them open (HOR-955), for its hero to start.
    if (save.baalSlain?.[cls] === 'hell' && !terrorOf(save, cls)) openTerror(save, cls);
    const banks = copies.filter((c) => c.kind !== 'run');
    const used = new Set<HeroCopy>([top]);
    // The kept hero a run went on from: the furthest one standing no further along than it, not yet anyone's.
    const bankOf = (r: HeroCopy) => furthest(banks.filter((k) => !used.has(k) && !furtherAlong(k.hero.run, r.hero.run)));
    const hero = ownHero(save, cls);
    delete hero.kept;
    delete hero.run;
    if (top.kind === 'run') {
      hero.run = top.hero;
      const bank = bankOf(top);
      if (bank) {
        hero.kept = bank.hero;
        used.add(bank);
      }
    } else hero.kept = top.hero;
    const retired: RetiredHero[] = [];
    for (const r of copies.filter((c) => c.kind === 'run' && !used.has(c))) {
      used.add(r);
      const bank = bankOf(r);
      if (bank) used.add(bank);
      const tier = r.hero.run.terror !== undefined;
      // The ladder's run under way was hers: it waits with her now.
      if (tier && terrorOf(save, cls)?.playing !== undefined) {
        delete terrorOf(save, cls)!.playing;
        delete terrorOf(save, cls)!.left;
      }
      retired.push({ ...(bank && { kept: bank.hero }), run: r.hero, reached: reachedBy(save, cls, bank ? [r, bank] : [r]), why: 'migration', ...(!tier && { playOut: true as const }) });
    }
    for (const k of banks.filter((c) => !used.has(c))) retired.push({ kept: k.hero, reached: reachedBy(save, cls, [k]), why: 'migration' });
    if (!retired.length) continue;
    any = true;
    addRetired(save, cls, retired);
    save.oneHeroNote = { ...save.oneHeroNote, [cls]: true };
  }
  return any;
}

/** The camp note's classes from a save (HOR-2275): known classes marked true; anything else dropped. */
function readOneHeroNote(save: Save, raw: unknown) {
  if (!isRecord(raw)) return;
  const due = Object.fromEntries(CLASSES.filter((cls) => raw[cls] === true).map((cls) => [cls, true as const]));
  if (Object.keys(due).length) save.oneHeroNote = due;
}

/** How far along a retired copy stands: her run's, else her bank's. */
const retiredStanding = (hero: Hero) => (hero.run ?? hero.kept)!.run;

/**
 * `heroes` retired for `cls` beside those already, the furthest along first, at most MAX_RETIRED: past it the lowest
 * (never one playing out) is kept aside untouched (retiredPastAside), so none is ever deleted.
 */
export function addRetired(save: Save, cls: ClassName, heroes: RetiredHero[]) {
  const list = [...retiredOf(save, cls), ...heroes].filter((h) => h.kept || h.run);
  list.sort((a, b) => (furtherAlong(retiredStanding(a), retiredStanding(b)) ? -1 : furtherAlong(retiredStanding(b), retiredStanding(a)) ? 1 : 0));
  while (list.length > MAX_RETIRED) {
    const i = list.findLastIndex((h) => !h.playOut);
    const [lowest] = list.splice(i >= 0 ? i : list.length - 1, 1);
    keepPastRetired(cls, lowest);
  }
  save.retired = { ...save.retired, [cls]: list };
}

/** Where the retired copies past MAX_RETIRED are kept aside (saveTrouble.ts setAside), a class's numbered from 0. */
export const retiredPastAside = (cls: ClassName, n: number) => `retired-past/${cls}/${n}`;

/**
 * A retired copy of `cls` past the MAX_RETIRED Akara lists (HOR-2240's review): kept aside under the class's next free
 * retiredPastAside, untouched, as a save this version can't read is; the diagnostics note it. Never deleted.
 */
function keepPastRetired(cls: ClassName, hero: RetiredHero) {
  let n = 0;
  while (readAside(retiredPastAside(cls, n)) !== null) n++;
  setAside(retiredPastAside(cls, n), JSON.stringify(hero), `a retired ${cls}`, `is past the ${MAX_RETIRED} Akara keeps`);
}

/** Whether `cls` owes the camp's one-time note on its one hero (HOR-2275), and its words: her level, her copies at Akara. */
export function oneHeroNote(save: Save, cls: ClassName): string | null {
  if (!save.oneHeroNote?.[cls]) return null;
  const name = heroName(cls);
  const level = nextHeroLevel(save, cls);
  return `Your ${name} is now one hero, level ${level}. Your other copies are kept at Akara.`;
}

/**
 * Whether Akara can restart `cls`'s hero (HOR-2277): one with a bank, past her first Baal (HOR-2387, the user's rule:
 * before it there's nothing to start over from), and no run of hers saved, which would go with her half-played: Akara's
 * menu ends it first (endHeroRun).
 */
export const canRestart = (save: Save, cls: ClassName) => !!keptHero(save, cls) && !!campSelf(save, cls) && !savedRun(save, cls);

/**
 * Akara's restart (HOR-2277, the user's rule): `cls`'s hero back to level 1, at Normal's Act I. She keeps the class's
 * gear, inventory, stash and hireling (his level follows hers), and Cain's gifts and quest marks (no gift paid twice);
 * her build goes (she drafts again from cards as she levels). Nightmare, Hell and the Terror tiers shut again until she
 * beats Baal on each (decided: a new climb), the tiers reopening at tier 1 with her best tier kept (Hero.best). The old
 * hero is retired whole, with what she'd reached, never deleted. A restart from level 99 earns her D2's full-set glow,
 * for good (HOR-2278, `glow`: no power in it; experience stops at 99 as D2's does, and the restart is the loop past it).
 * Whether it was done (canRestart).
 */
export function restartHero(save: Save, cls: ClassName): boolean {
  const hero = heroOf(save, cls);
  if (!hero || !canRestart(save, cls)) return false;
  const best = bestTier(save, cls);
  const glow = hero.glow || campSelf(save, cls)!.run.level >= MAX_LEVEL;
  addRetired(save, cls, [{ ...(hero.kept && { kept: hero.kept }), ...(hero.glow && { glow: true as const }), ...(hero.tomes && { tomes: hero.tomes }), reached: reachedNow(save, cls), why: 'restart' }]);
  shutLadder(save, cls);
  // A new hero (HOR-3060): her own climb record, made as she reaches the tiers.
  dropClimb(save, cls);
  save.heroes = { ...save.heroes, [cls]: { ...(glow && { glow: true as const }), ...(best > 0 && { best }) } };
  tidyHero(save, cls);
  return true;
}

/**
 * A Hardcore hero of `cls` dies (HOR-3537, docs/design/2026-10-26-hardcore.md "What dies, and what stays"), D2's rule:
 * the body and everything on it. Gone with her:
 * - her hero record (Save.heroes): level, experience, build, bank, saved run, glow and best tier;
 * - what she wears, carries and has in her Charms window, and the item in her hand where she picked it up from her
 *   doll, her bag or her charms (one from the stash goes back there: putBack);
 * - her fighting hireling's gear: he waits for the next hero, his level hers, as after Akara's restart;
 * - her difficulties, Baal slain and Terror ladder, Akara's free resets, her climb record and Cain's Terror tallies, as
 *   a restart shuts them (shutLadder): the next hero climbs from Normal;
 * - her class's Siege record (Save.siege, HOR-8243): The Infernal Siege's unlock and her best run.
 * Cain's gifts she carried unread go back to him, owed, for the next hero (cainRewards.ts giftsBack). Everything else
 * stays the save's: the bank's gold, Charsi's ranks and Imbues, the paid re-draft count, every stash tab, Cain freed
 * and the class's quest marks and gifts, the skill modifiers, the Codex's and the thief's counts, the hire list, the
 * Shattered Light, her buy-back and the LOOT FILTER. Her record in Save.fallen and the write are the caller's
 * (hardcoreDeath.ts). The run's unbanked gold is the run's (runSave.ts RunGold.lost).
 */
export function buryHero(save: Save, cls: ClassName) {
  const held = save.cursor?.cls === cls ? save.cursor : undefined;
  if (held) delete save.cursor;
  if (save.heroes?.[cls]) {
    const { [cls]: _, ...rest } = save.heroes;
    save.heroes = rest;
    tidyHero(save, cls);
  }
  delete save.equippedByClass[cls];
  // Her weapon set put away (HOR-5670) is on her too.
  dropPutAway(save, cls);
  delete save.inventoryByClass[cls];
  if (save.charmsByClass?.[cls]) {
    const { [cls]: _, ...rest } = save.charmsByClass;
    if (Object.keys(rest).length) save.charmsByClass = rest;
    else delete save.charmsByClass;
  }
  // The item in her hand: one taken from the stash goes back to it (never lost: with no room there, into the bag the
  // next hero opens), and Larzuk's Essence off the save's count back into it (HOR-8315); one from her doll, bag or
  // charms has died with her.
  const fromStash = held && ('uniques' in held.from || 'essences' in held.from || ('grid' in held.from && held.from.grid !== 'inventory' && held.from.grid !== 'charms'));
  if (held && fromStash) {
    save.cursor = held;
    putBack(save);
  }
  const mercs = save.mercs?.[cls];
  const fighting = mercs?.active && mercs.hired[mercs.active];
  if (fighting) delete fighting.worn;
  shutLadder(save, cls);
  if (save.resets?.[cls]) {
    const { [cls]: _, ...rest } = save.resets;
    if (Object.keys(rest).length) save.resets = rest;
    else delete save.resets;
  }
  dropClimb(save, cls);
  // Her life record (HOR-3540): a death's call has taken it already (hcLife.ts lifeDied); a grave's burial drops it.
  if (save.lives?.[cls]) {
    const { [cls]: _, ...rest } = save.lives;
    if (Object.keys(rest).length) save.lives = rest;
    else delete save.lives;
  }
  if (save.cain?.terror?.[cls]) {
    const { [cls]: _, ...rest } = save.cain.terror;
    save.cain.terror = rest;
  }
  // Her class's Siege record (HOR-8243; the owner, 18 Nov: "clear it"): The Infernal Siege's unlock and its best run go
  // with her, as her bank and gear; the next hero opens it again. The board's rows are the server's runs, and stay.
  if (save.siege?.[cls]) {
    const { [cls]: _, ...rest } = save.siege;
    if (Object.keys(rest).length) save.siege = rest;
    else delete save.siege;
  }
  // The class's craft (HOR-8625, Tools of the Trade): one under way or a crafted item waiting at the Forge goes with the
  // hero, as the hero's gear does. Kept, the next hero of the class collected the buried one's item.
  if (save.crafts?.[cls]) {
    const { [cls]: _, ...rest } = save.crafts;
    if (Object.keys(rest).length) save.crafts = rest;
    else delete save.crafts;
  }
  if (save.oneHeroNote?.[cls]) oneHeroNoted(save, cls);
  giftsBack(save, cls, [...stashItems(save), ...(save.inventoryByClass[cls] ?? [])]);
}

/** The classes with a living hero in `save`: one with a bank or a run of hers (Save.heroes), whom a death would bury. */
export const livingHeroes = (save: Save): ClassName[] => CLASSES.filter((cls) => !!(heroOf(save, cls)?.kept || heroOf(save, cls)?.run));

/**
 * Hardcore's graves as its save loads (HOR-3539, graves.ts): each hero whose hero id has a grave in any store beside the
 * save is dead, as her death would have left her: her grave's record laid in Save.fallen with the gear she wears in this
 * save, and she buried (buryHero). A save copied back from before her death can't raise her. Every hero with an id, not
 * the living alone (livingHeroes): one who has played Act I alone has her id and her life record but no bank and no run
 * yet, and a save that was never written after her death (a game without the Warlock writes none, HOR-4429) still holds
 * them. The classes buried.
 */
function buryGraved(save: Save): ClassName[] {
  const { graves } = gravesHeld();
  if (!graves.size) return [];
  const buried: ClassName[] = [];
  for (const cls of CLASSES) {
    const hero = save.climbs?.[cls]?.hero;
    const grave = hero ? graves.get(hero) : undefined;
    if (!grave || grave.cls !== cls) continue;
    const gear = packGear(save.equippedByClass[cls] ?? {});
    buryHero(save, cls);
    if (!save.fallen?.some((f) => f.hero === grave.hero)) save.fallen = addFallen(save.fallen, { ...grave, ...(gear && { gear }) });
    buried.push(cls);
    diagnostics.note('warn', `save: the ${cls} has a grave beside the save; laid among the fallen`);
  }
  return buried;
}

/**
 * Hardcore's mark (HOR-3539, Hero.unranked) on every living hero of `save`, who never ranks again: `why` the first
 * reason she was marked, kept. The classes newly marked.
 */
function markUnranked(save: Save, why: NonNullable<Hero['unranked']>): ClassName[] {
  const marked = livingHeroes(save).filter((cls) => !heroOf(save, cls)!.unranked);
  for (const cls of marked) heroOf(save, cls)!.unranked = why;
  if (marked.length) diagnostics.note('warn', `save: Hardcore's ${marked.join(', ')} marked ${why}, for good`);
  return marked;
}

/** Hardcore's mark on `cls`'s hero (HOR-3539, Hero.unranked), or null: none, or a Softcore save. */
export const unrankedWhy = (save: Save, cls: ClassName) => (save.mode === 'hc' ? (heroOf(save, cls)?.unranked ?? null) : null);

/**
 * The ladders a build before HOR-2512 wrote, which had no `cleared` (readTerrorRecord reads its best): one whose best
 * a restart or a swap may have carried over (a copy retired so had a ladder at least as far, and the best stands past
 * the tier open) takes what its hero has climbed since, the tier open less one. A death since then counts as a tier
 * not climbed, till her next clear: the replay row never reaches a tier she hasn't, and it's done once (`cleared` is
 * saved from now on).
 */
function climbedSince(save: Save, raw: unknown) {
  if (!isRecord(raw)) return;
  for (const cls of CLASSES) {
    const record = terrorOf(save, cls);
    const stored = raw[cls];
    if (!record || !isRecord(stored) || stored.cleared !== undefined || record.best < record.open) continue;
    const carried = retiredOf(save, cls).some((copy) => copy.why !== 'migration' && (copy.reached.terror?.best ?? 0) >= record.best);
    if (carried) record.cleared = Math.min(record.best, record.open - 1);
  }
}

/** Whether `cls`'s hero (or with `whose` a copy playing out her run) wears the restart's glow (HOR-2278). */
export const glowing = (save: Save, cls: ClassName, whose: Whose = 'hero') => !!recordOf(save, cls, whose)?.glow;

/**
 * A hero's bank as the waves' restart ends her saved tier run (restartTiers): the run's hero banked over her bank where
 * she stands further along there (standsFurther), or with no bank the run itself, banked as she stands (a copy the
 * one-hero migration retired with her run and no bank, HOR-2275: the restart deleted it, HOR-3067's review).
 */
function bankRunAsStands(kept: SavedRun | undefined, run: SavedRun): SavedRun {
  if (kept) return standsFurther(kept, run) ? bankAsStands(kept, run) : kept;
  // As takeSnapshot keeps a hero: Act V, and none of the run's own (bankAsStands keeps a bank's counters alone).
  return { ...bankAsStands(run, run), act: 5 };
}

/**
 * The Terror waves (HOR-3067) change what a tier clear is, and the Terror boards start again with them (HOR-3096), so
 * every hero climbs again from tier 1 (HOR-3097, the user's of 25 Oct), the retired ones Akara keeps too. Once a save,
 * ever (Save.wavesRestart): a ladder from before the waves has no `waves` mark (TerrorRecord.waves), and 20261025.1
 * drops that mark, so a rollback and a roll forward would restart it again (HOR-3067's review). For each class:
 * - a ladder without the mark, the hero's or a retired copy's, is tier 1 open, nothing best or cleared, three new offers
 *   at tier 1, no replay and no run in play;
 * - a tier run saved for CONTINUE, hers or a copy's, ends with no death's cost: she's banked as it stands
 *   (bankRunAsStands), as a new start banks her, and it's dropped;
 * - every best kept while the tiers are shut (Hero.best, a copy's `best`) goes, with a ladder or none (a hero Akara
 *   restarted carried it to her next openTerror);
 * - a class restarted loses its climb record (HOR-3060): syncClimbs makes her a fresh one; Cain's Terror tallies (Three
 *   in a Row, Every Act) start over; the quests done and their gifts stay.
 * Her level, build, gear, hireling, Charsi's ranks and Cain's gifts stay. The furthest tier any hero had cleared goes
 * on the mark, for the leaderboard's item check (climb.ts deepTier): her gear from there is still hers. Whether anything
 * restarted.
 */
export function restartTiers(save: Save, random: () => number = simRandom): boolean {
  if (save.wavesRestart || !holdsTerror(save)) return false;
  const old = (record: TerrorRecord | undefined) => !!record && !record.waves;
  const ladder = (): TerrorRecord => ({ open: 1, best: 0, cleared: 0, offers: rollOffers(1, random), waves: true });
  let deep = 0;
  for (const cls of CLASSES) {
    deep = Math.max(deep, bestTier(save, cls));
    for (const copy of retiredOf(save, cls)) deep = Math.max(deep, copy.reached.terror?.best ?? 0, copy.best ?? 0);
  }
  let any = false;
  for (const cls of CLASSES) {
    let restarted = false;
    const hero = heroOf(save, cls);
    if (old(save.terror?.[cls])) {
      if (hero?.run && hero.run.run.terror !== undefined) {
        hero.kept = bankRunAsStands(hero.kept, hero.run);
        delete hero.run;
      }
      save.terror![cls] = ladder();
      restarted = true;
    }
    if (hero?.best !== undefined) {
      delete hero.best;
      restarted = true;
    }
    for (const copy of retiredOf(save, cls)) {
      if (copy.best !== undefined) {
        delete copy.best;
        restarted = true;
      }
      if (!old(copy.reached.terror)) continue;
      if (copy.run && copy.run.run.terror !== undefined) {
        copy.kept = bankRunAsStands(copy.kept, copy.run);
        delete copy.run;
      }
      copy.reached = { ...copy.reached, terror: ladder() };
      restarted = true;
    }
    if (!restarted) continue;
    any = true;
    dropClimb(save, cls);
    if (save.cain?.terror?.[cls]) {
      const { [cls]: _, ...rest } = save.cain.terror;
      save.cain.terror = rest;
    }
  }
  save.wavesRestart = { deep };
  return any;
}

/**
 * Whether `save` holds anything of the Terror tiers: a ladder, a best kept while they're shut, a retired copy's. One
 * that holds none has nothing for the restart, and is marked as its tiers open (win.ts winAtFall, markWaves).
 */
function holdsTerror(save: Save) {
  return CLASSES.some((cls) => !!terrorOf(save, cls) || heroOf(save, cls)?.best !== undefined || retiredOf(save, cls).some((copy) => !!copy.reached.terror || copy.best !== undefined));
}

/**
 * The tiers open for a save that held none of them (win.ts winAtFall, Hell's Baal): its ladders are the waves' from the
 * first, so the restart never runs on it (Save.wavesRestart).
 */
export function markWaves(save: Save) {
  if (!save.wavesRestart && !CLASSES.some((cls) => terrorOf(save, cls) && !terrorOf(save, cls)!.waves)) save.wavesRestart = { deep: 0 };
}

/** The waves' restart's mark from a save or a code (Save.wavesRestart): its furthest tier, or none. */
export function readWavesRestart(raw: unknown): Save['wavesRestart'] {
  return isRecord(raw) && Number.isInteger(raw.deep) && (raw.deep as number) >= 0 && (raw.deep as number) <= MAX_TIER ? { deep: raw.deep as number } : undefined;
}

/**
 * The tier boxes (HOR-8337, terror.ts TIER_BOXES, the owner's of 27 Nov): HOR-8337's curve makes every tier past T266
 * harder, so each hero starts again by the deepest tier she has cleared ("someone that did t2000 can't start a 1"). Once
 * a save, ever, as a save or code from before TIER_BOX_VERSION loads: on the device (upgradeSave, a code's import) and
 * on the online server (serverRules.ts upgrade, which brings every online save up to it). A save this build writes is
 * at that version, so a save born now and climbed past T250 is never boxed; one the boxes changed keeps their mark
 * (Save.tierBoxes) too, which a build before keeps as it is, so a rollback writing it back at 21 never boxes it twice.
 * For each class, its hero's ladder and every retired copy's whose deepest tier (its best, or its climb's cleared)
 * reaches a box (boxLadder):
 * - the tier open is the box's tier, or stays where it was below it (a restart's or swap's new climb, deaths): the box
 *   never opens a tier she hasn't reached; three new offers at it where it moved;
 * - the best and the climb's cleared are the tier below the box at most, so the replay row (offline: `cleared`; the
 *   server's replay start: the best too, serverRules.ts) reaches nothing past it, the waypoint says "Best tier: 799"
 *   under "Terror 800", and nothing claims a tier past the box. A swap back brings a copy's ladder boxed the same;
 * - a tier run saved for CONTINUE that no longer fits (its climb's tier moved, or a replay past the box) ends with no
 *   death's cost, banked as it stands, as the waves' restart ends one (bankRunAsStands); a replay at or under the box
 *   plays on;
 * - a best kept while the tiers are shut (Hero.best, a copy's `best`) is the tier below its box at most: it's the score
 *   her next openTerror takes.
 * Kept: her level, build, gear, hireling, Charsi's ranks, Cain's quests and his Terror tallies (they count clears in a
 * row and acts, never a tier), The Siege's and the craft's records, Hardcore's fallen (dead heroes' records, history).
 * Her climb record too (Save.climbs): its hero id is her Hardcore life's and grave's, and its chain was the retired
 * service's; a cleared under its `seen` never starts it again (climb.ts syncClimb), and her next clears add steps. The
 * furthest tier any hero had cleared goes on the mark (`deep`), for the leaderboard's item check (climb.ts deepTier: the
 * gear she found deep stays legit, its damage and gold read at that tier). Each class whose hero's ladder moved is on
 * it too (`moved`), for the main menu's note. The mark is set only where some tier reached a box: a save under T250
 * everywhere is as it was. The classes so moved, to the tier each starts at; null where the mark says they've run.
 */
export function boxTiers(save: Save, random: () => number = simRandom): Partial<Record<ClassName, number>> | null {
  if (save.tierBoxes) return null;
  let deep = 0;
  const moved: Partial<Record<ClassName, number>> = {};
  // A best kept while the tiers are shut, at the tier below its box at most.
  const boxBest = (best: number) => {
    deep = Math.max(deep, best);
    const at = tierBox(best);
    return at === null ? best : Math.min(best, at - 1);
  };
  for (const cls of CLASSES) {
    const hero = heroOf(save, cls);
    const ladder = terrorOf(save, cls);
    if (ladder) {
      deep = Math.max(deep, ladder.best, ladder.cleared);
      const at = boxLadder(ladder, hero, random);
      if (at !== null) moved[cls] = at;
    }
    if (hero?.best !== undefined) hero.best = boxBest(hero.best);
    for (const copy of retiredOf(save, cls)) {
      if (copy.best !== undefined) copy.best = boxBest(copy.best);
      if (!copy.reached.terror) continue;
      deep = Math.max(deep, copy.reached.terror.best, copy.reached.terror.cleared);
      boxLadder(copy.reached.terror, copy, random);
    }
  }
  if (tierBox(deep) !== null) save.tierBoxes = { deep, ...(Object.keys(moved).length && { moved }) };
  return moved;
}

/**
 * `record` boxed (boxTiers), its saved tier run `holder`'s (the hero's, or the retired copy's whose ladder it is): the
 * tier it starts at now where the box moved its tier open, else null (under every box, or open below its box already).
 */
function boxLadder(record: TerrorRecord, holder: Hero | null, random: () => number): number | null {
  const at = tierBox(Math.max(record.best, record.cleared));
  if (at === null) return null;
  record.best = Math.min(record.best, at - 1);
  record.cleared = Math.min(record.cleared, at - 1);
  // The replay row's picker opens at a tier it reaches.
  if (record.pick !== undefined && record.pick > record.cleared) {
    if (record.cleared >= 1) record.pick = record.cleared;
    else delete record.pick;
  }
  const opened = record.open > at;
  if (opened) {
    record.open = at;
    // A Pandemonium level's or Uber Tristram's offer taken (its keys or organs spent, the record keeps it with their ids)
    // stays: it's sized on its own, never by the tier, and rolling it away would lose what it cost. The rest new at `at`.
    const spent = record.offers.filter((offer) => offer.keys?.length || offer.organs?.length);
    const fresh = rollOffers(at, random);
    record.offers = [...spent, ...fresh.slice(spent.length)];
    delete record.playing;
  }
  if (record.replay && record.replay.tier > record.cleared) delete record.replay;
  const run = holder?.run;
  if (holder && run && run.run.terror !== undefined) {
    const tier = run.run.terror;
    // A replay's run plays on at its tier; a climb's at the tier open, where the box didn't move it.
    const fits = record.replay ? tier === record.replay.tier : !opened && tier <= record.open;
    if (!fits) {
      holder.kept = bankRunAsStands(holder.kept, run);
      delete holder.run;
      delete record.playing;
      delete record.replay;
    }
  }
  if (record.playing === undefined && record.replay === undefined) delete record.left;
  return opened ? at : null;
}

/** The tier boxes' mark from a save or a code (Save.tierBoxes): its furthest tier and the classes moved, or none. */
export function readTierBoxes(raw: unknown): Save['tierBoxes'] {
  const tier = (value: unknown, min: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= MAX_TIER;
  if (!isRecord(raw) || !tier(raw.deep, 0)) return undefined;
  const given = isRecord(raw.moved) ? raw.moved : {};
  const moved: Partial<Record<ClassName, number>> = {};
  for (const cls of CLASSES) {
    const at = given[cls];
    if (tier(at, 1)) moved[cls] = at;
  }
  return { deep: raw.deep, ...(Object.keys(moved).length && { moved }) };
}

/** The main menu's notes for the classes the tier boxes moved (boxTiers' or a mark's `moved`), each once. */
export function tellTierBoxes(moved: Partial<Record<ClassName, number>> | null | undefined) {
  for (const cls of CLASSES) {
    const tier = moved?.[cls];
    if (tier !== undefined) tell(`terror:boxes:${cls}`, tierBoxNote(heroName(cls), tier));
  }
}

/** `cls`'s difficulties past Normal, Baal slain and Terror tiers shut: a new climb's (restartHero, a swap's lower copy). */
function shutLadder(save: Save, cls: ClassName) {
  delete save.unlocked[cls];
  if (save.baalSlain?.[cls]) {
    const { [cls]: _, ...rest } = save.baalSlain;
    save.baalSlain = rest;
    if (Object.keys(rest).length === 0) delete save.baalSlain;
  }
  if (save.terror?.[cls]) {
    const { [cls]: _, ...rest } = save.terror;
    save.terror = rest;
    if (Object.keys(rest).length === 0) delete save.terror;
  }
}

/**
 * Akara swaps `cls`'s retired hero `index` back in as its hero (HOR-2277): she takes back what she'd reached (the
 * difficulties, Baal slain, her Terror ladder; the best tier stays the class's highest), and the hero she replaces
 * retires whole in turn. Her run, if one plays out, is the hero's now. Whether it was done: not with a run of the hero's
 * saved (canRestart's rule), nor a copy that isn't there.
 */
export function swapRetired(save: Save, cls: ClassName, index: number): boolean {
  // Hardcore has no swap (HOR-3537): a hero Akara retires rests for good, or a living copy would be a hero to fall back on.
  if (save.mode === 'hc') return false;
  const list = retiredOf(save, cls);
  const copy = list[index];
  if (!copy || savedRun(save, cls)) return false;
  const hero = heroOf(save, cls);
  const best = Math.max(bestTier(save, cls), copy.reached.terror?.best ?? 0, copy.best ?? 0);
  const out: RetiredHero | null = hero && (hero.kept || hero.run) ? { ...(hero.kept && { kept: hero.kept }), ...(hero.glow && { glow: true as const }), ...(hero.tomes && { tomes: hero.tomes }), reached: reachedNow(save, cls), why: 'swap' } : null;
  save.retired = { ...save.retired, [cls]: list.filter((_, i) => i !== index) };
  shutLadder(save, cls);
  // Another hero (HOR-3060): her record is made again, claiming what she had climbed.
  dropClimb(save, cls);
  const { unlocked, baalSlain, terror } = copy.reached;
  if (unlocked) save.unlocked[cls] = unlocked;
  if (baalSlain) save.baalSlain = { ...save.baalSlain, [cls]: baalSlain };
  if (terror) save.terror = { ...save.terror, [cls]: { ...JSON.parse(JSON.stringify(terror)), best: Math.max(terror.best, best) } };
  save.heroes = {
    ...save.heroes,
    [cls]: { ...(copy.kept && { kept: copy.kept }), ...(copy.run && { run: copy.run }), ...(copy.glow && { glow: true as const }), ...(copy.tomes && { tomes: copy.tomes }), ...(!terror && best > 0 && { best }) },
  };
  if (out) addRetired(save, cls, [out]);
  tidyRetired(save, cls);
  tidyHero(save, cls);
  return true;
}

/** The camp's note has shown for `cls`: never again. */
export function oneHeroNoted(save: Save, cls: ClassName) {
  if (!save.oneHeroNote?.[cls]) return;
  const { [cls]: _, ...rest } = save.oneHeroNote;
  if (Object.keys(rest).length) save.oneHeroNote = rest;
  else delete save.oneHeroNote;
}

/** One class's worn gear, by slot. */
export type Equipped = Partial<Record<EquipSlot, Item>>;

export interface Save {
  /**
   * 10 since a class has one hero (HOR-2240, HOR-2275: `heroes` and `retired`); version 9's saved runs and kept heroes
   * (`runs`, `snapshots`) are migrated into them as it's read (migrateHeroes), and an older version keeps a version 10
   * save aside whole before it plays it (HOR-1252).
   * 9 since Deckard Cain's quests (HOR-1633, quests.ts: `cain`); version 8 has none, and reads as it is.
   * 8 since the Terror tiers (HOR-558, `terror`, and the `terror` slot of `snapshots`); version 7 has neither, and reads
   * as it is.
   * 7 since the hero who beat Baal is kept to start the next difficulty (HOR-465, `snapshots`); version 6 has none, and
   * reads as it is.
   * 18 since six shared tabs (HOR-7065, `stashTabs` shared4-6), where there were three; an older one reads as it is.
   * 6 since the stash is D2R's (HOR-405): `stashTabs`, each hero's personal tab and three shared ones, 10×10 each;
   * version 5's one 6×8 `stash` every hero shared is the first shared tab now, its items on the same cells.
   * 5 since each item in an inventory or the stash keeps its cell (HOR-181); older ones were packed afresh each time.
   * 4 since each hero carries its own inventory beside the shared stash; version 3's one shared `inventory` is the
   * stash now. 3 since Nightmare and Hell (`bestTimes`, `unlocked`); version 2 had one `bestTime`, Normal's. 2 since
   * gear is worn per class; a save without a version is version 1, whose one `equipped` set every class shared.
   */
  version: number;
  gold: number;
  /**
   * Charsi's ranks by ware. A ware this build doesn't know (a newer build's, read by an older build) is kept here as it
   * was, unused, so the build that sells it finds it again (HOR-2820, readRanks).
   */
  ranks: Partial<Record<PowerUpId, number>>;
  /**
   * Ranks bought past each ware's maximum (HOR-380), for a ware at its maximum that has them (PowerUpDef.endless): each
   * a whole number up to MAX_EXTRA_RANKS. A ware this build doesn't know keeps its count, as in ranks. Unset while empty.
   */
  extraRanks?: Partial<Record<PowerUpId, number>>;
  /** How many times Charsi has imbued an item (HOR-380), which each Imbue's price rises with. Unset while none. */
  imbues?: number;
  /**
   * The plain base Charsi shows each class to imbue (HOR-380), rolled when first shown and replaced once imbued and
   * after each of its runs, as her stock is. Like her stock, a save code doesn't carry it. Unset while empty.
   */
  imbueByClass?: Partial<Record<ClassName, Item>>;
  /** The longest run on each difficulty, in seconds (0: none yet). */
  bestTimes: Record<Difficulty, number>;
  /** The hardest difficulty each class has opened by killing Baal on the one below; a class not listed has Normal only. */
  unlocked: Partial<Record<ClassName, Difficulty>>;
  /**
   * The stash (HOR-405), D2R's: tabs of 10×12 by their id, each hero's personal tab under its class and the ones every
   * hero shares (HOR-145) under shared1-6 (three till HOR-7065), where gear goes from one hero to another, at Charsi's
   * between runs. A tab not listed is empty.
   */
  stashTabs: StashTabs;
  /**
   * The stash's Uniques tab (HOR-846, uniquesTab.ts): one of each of D2's uniques, every hero's, each in its own place
   * (so no cell of its own), at most one of a name. It came with no version of its own: an older version keeps the field
   * as it is, unread, and a save code carries it. Unset while empty.
   */
  uniques?: Item[];
  /** What each hero carries, its own D2 10×4 inventory: drops picked up and Charsi's wares land here. */
  inventoryByClass: Partial<Record<ClassName, Item[]>>;
  /**
   * Each hero's Charms window (HOR-1367, itemGrid.ts CHARMS), 8×4 (HOR-9458; 5×4 before): the charms that count for her, each on its cell, as
   * her inventory's lie. Only charms go in. Since version 13; unset while empty.
   */
  charmsByClass?: Partial<Record<ClassName, Item[]>>;
  /**
   * Each class wears its own gear, as each D2 character does; a class starts with nothing on. The gear that counts, and
   * only it: with weapon swap (HOR-5670) its weapon and shield are the active set's, whichever that is.
   */
  equippedByClass: Partial<Record<ClassName, Equipped>>;
  /**
   * Each class's weapon set put away (HOR-5670, weaponSwap.ts): which of D2's I and II it wears now, and the other set's
   * weapon and shield, which count for nothing. Additive, with no version of its own: a save without it has set I on and
   * set II empty, and an older version keeps the field as it is. A save code carries it. Unset while every class has set
   * I on and set II empty.
   */
  weaponSets?: Partial<Record<ClassName, WeaponSets>>;
  /**
   * Each hero's gear sets (HOR-8608, gearSets.ts): up to three a class, each the ids of what she wore, of her weapon set
   * put away and of her charms, to put on again in one press. Additive, with no version of its own: an older version
   * keeps the field as it is, and an older build's import leaves it behind. A save code carries it. Unset while none is
   * saved.
   */
  gearSets?: Partial<Record<ClassName, (GearSet | null)[]>>;
  /**
   * Charsi's gear for sale to each class (HOR-123), rolled when first shown and replaced after each of its runs. A save
   * code doesn't carry it: an imported save starts with fresh stock (readImported).
   */
  stockByClass: Partial<Record<ClassName, Item[]>>;
  /**
   * Her gamble for each class (HOR-173): the unidentified bases on offer, rolled when first shown and replaced after
   * each of its runs. Like her stock, a save code doesn't carry it.
   */
  gambleByClass: Partial<Record<ClassName, Item[]>>;
  /**
   * Akara's potions each class has bought for its next run's belt (HOR-3298, akaraWares.ts), in the order bought: a
   * fresh run's belt takes them (takeBought), and so does a run CONTINUE puts back, its saved run holding them in the
   * same write (HOR-5649, takeBoughtContinued). Additive, with no version of its own: an
   * older version keeps the field as it is. A save code carries it. Unset while none is waiting.
   */
  beltBought?: Partial<Record<ClassName, AkaraPotion[]>>;
  /**
   * Akara's caster weapons for sale to each class (HOR-3298, akaraWares.ts akaraStockFor): six magic wands, scepters,
   * staves and orbs, rolled when her window first shows them and cleared by each of its runs (restock), so the next look
   * rolls anew. Additive, with no version of its own: an older version keeps the field as it is. Like Charsi's stock, a
   * save code doesn't carry it. Unset while none is rolled.
   */
  akaraByClass?: Partial<Record<ClassName, Item[]>>;
  /**
   * The Secret Cow Level (HOR-215, cowLevel.ts). `baalSlain`: the hardest difficulty each class has slain Baal on, as
   * D2's cow portal opens only after Baal on its difficulty; a class not listed has slain him on the one below the
   * difficulty it has opened (`unlocked`), if any, all that saves from before kept. Unset while empty. Wirt's Leg is an
   * item in the inventory (HOR-376, items.ts wirtsLeg); saves from before kept it as `wirtsLeg`, the classes carrying
   * one, which becomes a leg in each of those heroes' inventories as the save is read (giveLegs). Their `cowPortals`,
   * the difficulties a class had transmuted a leg and a Tome on (HOR-215), give that leg back: the portal opens where
   * Griswold falls for a hero carrying it now (HOR-375).
   */
  baalSlain?: Partial<Record<ClassName, Difficulty>>;
  /**
   * Best times on a difficulty a run continued into past Baal (HOR-375): from when it went on into it to its Baal, kept
   * apart from `bestTimes`, a fresh run's, which Charsi's stock and gamble go by. Unset while empty.
   */
  continuedBest?: Partial<Record<Difficulty, number>>;
  /**
   * What heroes have sold to Charsi (HOR-261), the newest first, each with its hero: hers to buy back between runs
   * until that hero's next run, as many as her page holds (sellTo). Unset while empty.
   */
  sold?: SoldItem[];
  /**
   * The item in the hand on the character screen (HOR-181), whose hero it is and where it was picked up from: kept in
   * the save, so a reload or a crash with an item in hand puts it back (putBack) rather than lose it.
   */
  cursor?: Held;
  /**
   * Each class's one hero (HOR-2240, Hero): her bank (as the last Baal she killed or tier she cleared fell) and her run
   * under way, which CONTINUE starts over. Version 10 folded version 9's saved runs (`runs`, HOR-314) and kept heroes
   * (`snapshots`, HOR-465, by start) into it (migrateHeroes). No gear in it: hers is the class's own, above. Unset while
   * empty.
   */
  heroes?: Partial<Record<ClassName, Hero>>;
  /**
   * Each class's retired heroes (HOR-2240, RetiredHero): every copy version 9 kept beside the one who became the hero,
   * and the heroes a restart or a swap at Akara retired, the furthest along first. Never deleted. Unset while empty.
   */
  retired?: Partial<Record<ClassName, RetiredHero[]>>;
  /** The classes owed the camp's one-time note that the class has one hero now (HOR-2275, oneHeroNote). Unset while none. */
  oneHeroNote?: Partial<Record<ClassName, true>>;
  /** The skills each class's gear casts that the player rested (gearRest.ts, HOR-4539), by skill id. Unset while none. */
  gearRested?: Partial<Record<ClassName, string[]>>;
  /**
   * The run under way (HOR-324): set as it starts, and gone with its end's restock. One still here as the game opens was
   * left by a closed tab, a crash or a reload, and is restocked for then (restockLeft). A save code doesn't carry it.
   */
  underway?: Underway;
  /**
   * The hint to the inventory has shown (HOR-413, inventoryHint.ts): once a save, as the first gear a hero can wear is
   * picked up, or never once the inventory has been opened. Unset until then.
   */
  inventoryHinted?: true;
  /**
   * The camp's waypoint has been taken (HOR-1290, campHint.ts): till then each arrival in the camp names it and the
   * heroes round the bonfire. Unset until then. A save code carries it.
   */
  waypointFound?: true;
  /**
   * The camp has named the Dark Wanderer by its bonfire (HOR-3538, campHint.ts): once a save, after the waypoint is
   * known. Unset until then. A save code carries it.
   */
  wandererNamed?: true;
  /**
   * Tools of the Trade (HOR-8111, craftSave.ts): each class's craft, its last or the one under way, by the account object
   * online. Unset for a class that never played it (Charsi's "!" while the mode is open to her). Kept as it is by a
   * build that doesn't know it, as every field this version doesn't read.
   */
  crafts?: Partial<Record<ClassName, CraftRecord>>;
  /**
   * The developer's note has been read (HOR-514, betaNote.ts): shown once, as the main menu first shows, and never again
   * after its OK. Unset until then. A save code carries it.
   */
  betaNoted?: true;
  /**
   * The notice that a hero is kept to start the next difficulty has shown (HOR-532, betaNote.ts keptNoteDue): once, over
   * Baal's screen, the first time his death keeps one. Unset until then. A save code carries it.
   */
  keptNoted?: true;
  /**
   * The offer of a fresh start has been answered, or isn't for this save (HOR-1053, betaNote.ts freshStartDue): a save
   * from before it with progress gets it once over the main menu; a new one or an empty one is marked so as it's read, and
   * a save code's as it's imported (Game.transferSave). A save code doesn't carry it.
   */
  freshStartOffered?: true;
  /**
   * Each class's Terror tiers (HOR-558, terror.ts): the tier it has open, its best cleared (the score), and the three
   * offers at the campfire, with the one being played. Set as Hell's Baal falls to it. A save code carries it. Unset
   * while empty.
   */
  terror?: Partial<Record<ClassName, TerrorRecord>>;
  /**
   * Each class's Siege (HOR-8155, siege/siege.ts): its best run (The Infernal Siege's old opened flag, read no more: the Pit's Terror 300 opens it, HOR-8728).
   * Set as a run of it ends, or as it opens. A save code carries it. Unset while empty.
   */
  siege?: Partial<Record<ClassName, SiegeRecord>>;
  /**
   * Akara's free resets taken (HOR-1127, HOR-2240: resetHero), by class: one for each difficulty the hero has beaten
   * (Nightmare's, Hell's, the tiers'), as D2's Akara resets once a difficulty; version 9's, taken for its kept heroes,
   * count as the one hero's. A save code carries it. Unset while empty.
   */
  resets?: Partial<Record<ClassName, SnapshotStart[]>>;
  /**
   * Akara's paid re-drafts (HOR-2277: resetHero, resetPrice), by class: each raises the next one's price, to its cap. A
   * restart or a swap keeps the count, as it's the class's; a save code carries it. Unset while empty.
   */
  paidResets?: Partial<Record<ClassName, number>>;
  /**
   * The build from before each class's last re-draft (HOR-7957, buildKept.ts): her bank and saved run as they stood,
   * her Skill Modifier options, and where the re-draft left her, for Akara to restore while her bank stands there.
   * Written by the camp's actions alone, never a run's; additive, with no version of its own: an older version keeps the
   * field as it is. A save code doesn't carry it. Unset while none is kept.
   */
  buildKept?: Partial<Record<ClassName, KeptBuild>>;
  /**
   * Each class's hirelings (HOR-1680, hire.ts): the one fighting for it and one record a type it has hired, the others
   * waiting with Kashya, and its free first Rogue once Blood Raven falls. Its kept heroes share them, as its gear. A save
   * code carries it. Unset while empty.
   */
  mercs?: Partial<Record<ClassName, Mercs>>;
  /** The furthest act any hero has reached (HOR-1680, hire.ts): the hire list opens a type by it. Unset: Act I's. */
  hireOpen?: HireOpen;
  /**
   * Deckard Cain (HOR-1633, quests.ts CainRecord): the class that first freed him, each class's quests done with their
   * marks, and its Terror tallies. Unset while he waits in Tristram. A save code carries it; START OVER clears it.
   */
  cain?: CainRecord;
  /**
   * The Search for Cain's first word (HOR-1634, cainSearch.ts akaraWord): the hardest difficulty Akara has asked each
   * class on, so she says D2's A1Q4InitAkara the first time she's clicked there, and not again. A save code carries
   * it. Unset while she's asked no one.
   */
  searchAsked?: Partial<Record<ClassName, Difficulty>>;
  /**
   * The free resets taken before HOR-2066's fixed re-draft are given back (repairRedrafts), or a reset since was this
   * version's: set once, so they're given back once. A save code carries it.
   */
  redraftsRepaired?: true;
  /**
   * The free resets taken while the re-draft evolved nothing (HOR-2066's builds, 20261022.1 and .2) are given back
   * (repairRedrafts, HOR-2302), or a reset since was this version's: set once, as `redraftsRepaired`. A save code
   * carries it.
   */
  redraftEvolutionsRepaired?: true;
  /**
   * Skill modifiers (HOR-2581, skillModSave.ts): each class's points and the option each of its skills has on. Unset
   * while none. A save code carries it.
   */
  skillMods?: Partial<Record<ClassName, ModRecord>>;
  /**
   * Runs begun since the last Horadric Codex dropped (HOR-2581, codexDrop.ts): its bad-luck protection, the account's.
   * Unset is none. A save code carries it.
   */
  codexDry?: number;
  /**
   * The runs since the last that had a treasure thief (HOR-2552, thief.ts thiefChance), every hero's together: each run
   * without one raises the next one's chance, and one with him sets it back to none. A save code carries it. Unset: none.
   */
  thiefDry?: number;
  /**
   * The LOOT FILTER (HOR-1641, lootFilter.ts): what of the gear walked onto is hidden or sold rather than picked up.
   * Each save its own; a save code carries it. Unset: off, the default. A save's AUTO SELL from before it (HOR-1265:
   * `autoSell`, magic, rare or both) is read as its SELL lines.
   */
  lootFilter?: LootFilter;
  /**
   * The leaderboard (HOR-2716, leaderboardId.ts): the anonymous id its runs go under, the name set in the board's panel,
   * SEND MY RUNS off, and whether the save came in by an import. A save code carries it. Unset until a run is sent.
   */
  leaderboard?: LeaderboardIdentity;
  /**
   * Each class's climb record (HOR-3060, climb.ts): its hero's permanent id and her Terror clears since the last run the
   * leaderboard confirmed, which every run sends. Additive, with no version of its own: an older version keeps the field
   * as it is and an older build's import leaves it behind; nothing in the game depends on it, and one missing or damaged
   * only leaves her runs unverified. A save code carries it. Unset till a class reaches the tiers.
   */
  climbs?: Partial<Record<ClassName, SavedClimb>>;
  /**
   * The chase ledger's entries (HOR-6135, chase.ts): the finds and spends of the ubers' chase items, by id, that no
   * stored clear has confirmed yet, which every run sends. Additive, as `climbs`: one missing or damaged only leaves a
   * run wearing what it vouched for unverified. A save code carries it. Unset with none.
   */
  chase?: ChaseRecord;
  /**
   * Every chase item the save spent (HOR-6641, chase.ts chaseSpent), by id, the latest: each is spent once, in the run
   * it first went in, however often the uber it opened is fought again. A save code carries it.
   */
  chaseSpent?: string[];
  /**
   * The Diablo Clones waiting (HOR-406, clone.ts), by the hero a Stone of Jordan called each for: the Stone's id. Till
   * she slays him. A save code carries them.
   */
  clones?: Partial<Record<ClassName, CloneCall>>;
  /** The Stones of Jordan the save sold with a hero's tiers open (HOR-406, clone.ts sojSold), by id: each calls once. */
  sojSold?: string[];
  /**
   * The Pandemonium Event's keys and organs the save holds (HOR-6157, pandemonium.ts), by code, each by its id: every
   * hero's, as a shared tab is. A save code carries them. Unset with none.
   */
  pandemonium?: Partial<Record<PandemoniumCode, string[]>>;
  /**
   * The Pandemonium levels a key set has opened this cycle (HOR-6176, pandemonium.ts spendKeys): the next set opens one
   * of the rest, and with the third the cycle starts over (unset). A save code carries it.
   */
  pandemoniumDone?: UberLevel[];
  /**
   * The essences the save holds (HOR-8315, essences.ts), every hero's, off every grid as the keys are: their stacks as
   * items, 99 a stack, each kind shown and spent as one count. Since version 21 (ESSENCE_COUNT_VERSION); a save code
   * carries them. Unset with none.
   */
  essences?: Item[];
  /**
   * The Stones of Jordan the save held as HOR-406's build first took it up went on the chase ledger as finds (clone.ts
   * startSojLedger, Game.ts): once a save, an imported one's too.
   */
  sojLedger?: true;
  /**
   * When this build made the save (seconds since 1970, HOR-3060): no item in it is older. Unset for a save from before,
   * though one loaded by 20261025.1 has it as that load's. The leaderboard never reads it (chains.ts itemsFit).
   */
  born?: number;
  /**
   * Copied from an online save by COPY TO OFFLINE (HOR-8632, online/copyOffline.ts): its birth and heroes are an online
   * account's, so the save claims no wings or glow for another account (online/claim.ts readClaim). The seal covers it.
   */
  fromOnline?: true;
  /**
   * The Terror waves' restart (HOR-3097, restartTiers) has run on this save, or it was made by a build with the waves:
   * it never runs again. A field of its own, which 20261025.1 keeps as it is (its loadSave keeps the fields it doesn't
   * know), where it drops each ladder's `waves` mark: a rollback and a roll forward don't restart the ladders twice
   * (HOR-3067's review). `deep`: the furthest tier any of its heroes had cleared before it, which the leaderboard's item
   * check still allows her gear (climb.ts deepTier). A save code carries it.
   */
  wavesRestart?: { deep: number };
  /**
   * The tier boxes (HOR-8337, boxTiers) changed this save: they never run on it again. Set only where they moved
   * something; a save at TIER_BOX_VERSION or past is never boxed either way. A field of its own, which a build before
   * keeps as it is (upgradeSave keeps the fields it doesn't know), so a rollback writing the save back at 21 and a roll
   * forward never box a ladder twice (a second run would read T800 as the T550 box). `deep`: the furthest
   * tier any of its heroes had cleared before them, which the leaderboard's item check still allows her gear (climb.ts
   * deepTier). `moved`: each class whose hero's ladder they moved, and the tier it starts at now, which the main menu
   * says once (tierBoxNote; an online page from the save the server moved, online/page.ts). A save code carries it.
   */
  tierBoxes?: { deep: number; moved?: Partial<Record<ClassName, number>> };
  /**
   * The Shattered Light (HOR-3194, quests.ts LightRecord): the Worldstone Shards found, Tyrael's wings granted to the
   * whole save, and the heroes who wear them. Additive, with no version of its own: an older version keeps the field as
   * it is. Read strictly (readLight), sealed with the rest, and held to the rule checks (saveCheck.ts lightProblem). A
   * save code carries it. Unset before the first shard.
   */
  light?: LightRecord;
  /**
   * The Stolen Presents (HOR-9089, quests.ts ChristmasRecord): the presents taken back from Krampus at Christmas. Additive
   * as `light` is, read strictly (readChristmas), sealed with the rest. A save code carries it. Unset before the first.
   */
  christmas?: ChristmasRecord;
  /**
   * The last day the Christmas tree gave a present (HOR-9090, christmasGift.ts giftDay): a UTC day number, the camp's
   * save action's alone (saveActions.ts christmasGift), never a run's. Unset before the first.
   */
  christmasGift?: number;
  /**
   * Hardcore's save (HOR-3532, saveMode.ts): set on every save of the Hardcore key, absent on Softcore's. Under the seal,
   * which is Hardcore's own key's (saveSeal.ts, HOR-3539), so a save can't be relabeled; no code is made of one
   * (saveCode), and an import refuses a code that says it (readSaveCode).
   */
  mode?: 'hc';
  /**
   * Hardcore's dead (HOR-3537, fallen.ts): each hero who died, for good, the newest first, the newest FALLEN_GEAR with
   * their worn gear packed. Hardcore's alone: read only into a Hardcore save, strictly (readFallen), and sealed with it.
   * None comes back. Unset while none has fallen.
   */
  fallen?: FallenHero[];
  /**
   * Hardcore's generation (HOR-3539, graves.ts): a count every write of a Hardcore save raises (writeSave), kept beside
   * the save too. A save loading below the highest the stores beside it hold was copied back over a newer one. Read only
   * into a Hardcore save, sealed with it. Unset before its first write.
   */
  gen?: number;
  /**
   * Hardcore's life records (HOR-3540, hcLife.ts): each living hero's runs since the leaderboard service last confirmed
   * one, under her hero id, the ticket of her run open and why she doesn't rank, once the service says so. Read only into
   * a Hardcore save (readLives), sealed with it. Unset till her first run.
   */
  lives?: Partial<Record<ClassName, SavedLife>>;
  /**
   * Hardcore's deaths waiting for the service's word (HOR-3540, hcLife.ts lifeDied): each death's call, sent at once and
   * again whenever the game reaches the service, till it's confirmed. Read only into a Hardcore save. Unset with none.
   */
  lifeOut?: HcDeathRecord[];
  /**
   * Hardcore's check-ins, acts and check-outs waiting for the service's answer (HOR-4673, hcLife.ts queueLifeCall), oldest
   * first, tried again till answered. Read only into a Hardcore save. Unset with none.
   */
  lifeCalls?: LifeCallOut[];
}

/** A tab of the stash as the save keys it (HOR-405, 2027-01-02): a hero's personal tab by its class, a shared one by its own id, or the Gems tab. */
export type StashTabId = ClassName | SharedTab | typeof GEMS_TAB;
export type StashTabs = Partial<Record<StashTabId, Item[]>>;

/** An item in the hand: `cls`'s, picked up from `from`. */
export interface Held {
  item: Item;
  cls: ClassName;
  from: Origin;
  /**
   * Lifted by a right-click (HOR-4663), as D2's tome turns the cursor into its scroll: Larzuk's Essence to use, which an
   * item it can't socket refuses rather than swapping with it. Never read back from a save.
   */
  use?: true;
}

/**
 * Whether selling the item in hand asks first (HOR-8023): one taken off a paper doll, the hero's or her mercenary's, so
 * a stray tap on Sell beside Stash doesn't sell what she wears. From the inventory or the stash it sells at once (the
 * owner, 15 Nov: "i'd only ask if the item was equipped. not from inventory. otherwise asking gets friction"). Never at
 * the Forge's anvil, where nothing is sold.
 */
export function sellAsks(held: Held | undefined, atForge: boolean): boolean {
  return !!held && 'slot' in held.from && !atForge;
}

/** The page's save's key: Softcore's `d2-survivors/save/v1`, or Hardcore's `d2-survivors/hc/v1` (saveMode.ts, HOR-3532). */
const saveKey = () => saveKeys().save;
/**
 * 11 (HOR-2866): the save carries its tamper seal (saveSeal.ts); nothing else changed, and a version 10 save is sealed
 * as it's next written. 12 (HOR-174): items may be set items, which an older version's readItem drops whole, so it keeps
 * a version 12 save aside before playing it (keepNewer); nothing else changed, and a version 11 save reads as it is.
 * 13 (HOR-1367): items may be charms, which an older version's readItem drops whole where it reads them (the inventory,
 * the stash, the Uniques tab's Gheed's Fortune), and each hero has her Charms window (`charmsByClass`), a field it keeps
 * as it is; it keeps a version 13 save aside first, and this one brings the charms back (DROPPED_BELOW). A version 12
 * save reads as it is, with no charms.
 * 14 (HOR-180): items may be runewords, which an older version's readItem drops whole where it reads them, the Uniques
 * tab's too; it keeps a version 14 save aside first, and this one brings them back (DROPPED_BELOW). A version 13 save
 * reads as it is, with no runewords.
 * 16 (HOR-6177): the stash's tabs are 12 rows tall, where they were 10. An older version reads an item on the two new
 * rows as one with no cell, laying it where its tab has room or keeping it loose, and lists no more than its tab's 110,
 * dropping the rest; it keeps a version 16 save aside first, and this one brings back what it cut (DROPPED_BELOW) and
 * the cell of each it kept loose. A version 14 save reads as it is, its items where they lie. (15 is the weapon sets' code's,
 * SETS_CODE_VERSION, which no stored save says, and 17 the runewords' bases' code's, BASES_CODE_VERSION, nor that.)
 * The Uniques tab keeping a runeword on each kind of base (HOR-6356) needs none: an older version reads a second one
 * of a name as a twin and moves it to the shared tabs (readUniques), where this one's Collect puts it back.
 * 18 (HOR-7065): six shared tabs, where there were three (shared4-6). An older version reads them as tab ids it doesn't
 * know and drops them, items and all; it keeps a version 18 save aside first, and this one brings back what it dropped
 * (DROPPED_BELOW). A version 17 or older save reads as it is, its three tabs where they were and the new ones empty.
 * 19 (HOR-7782): an item's tempers are capped at 2 a temper line, at most 10 (leaderboard/forge.ts temperCap). An older
 * version's item past its cap is trimmed to it, or to twice it where its Hellforge went god tier, once as the save comes
 * up to 19 (forge.ts trimItemForge, trimForges), the trimmed tempers' essences owed back on the item (Item.forgeOwed),
 * which the camp pays. The bump is what brings the online server's saves through the same trim (HOR-7765); no field
 * changed shape, so an older version reads a version 19 save as it is.
 * 20 (HOR-8244, with the endgame: The Siege, the Pit, Tools of the Trade): no field changes shape, and the migration
 * does nothing. The bump is the rollback's safety: a build before the endgame meets its save as a newer build's, so
 * online its page stops (A NEW BUILD IS OUT, HOR-7766) and acts on nothing, and offline it keeps the save aside whole
 * before reading it (HOR-1252). Read as its own, the build before's readSavedRun knew no `siege` and dropped a saved
 * Siege run's clock, acts, depth and boons; this version brings them back from the aside (bringNewerBack,
 * siegeRunBack) where the run is otherwise as it was.
 * 21 (HOR-8315, with the endgame): the essences are kept in a count of their own off the grids (`essences`,
 * essences.ts). A save from before has every essence stack on its grids and in the hand moved into it once, its ids
 * and counts as they were (moveEssencesIn); the online server's saves go through the same move (HOR-7765). An older
 * version keeps the field as it is (a field it doesn't know), and what it puts on a grid meanwhile is moved in when
 * this version reads the save again; online its page stops at a newer save (A NEW BUILD IS OUT, HOR-7766).
 * 22 (HOR-8337, with the Terror tier curve, TIER_BOX_VERSION): the tier boxes (boxTiers), each ladder past T250
 * starting at its box, on a save or code from before, once (a save they changed keeps their mark, Save.tierBoxes). The
 * bump brings every online save up through the server's upgrade (serverRules.ts upgrade runs it only on a save below
 * this), and is the rollback's safety as 20's: a build before meets the save as a newer build's.
 * 23 (HOR-9015): a god tier is marked on the item's Forge state (`g`), as a brick no longer closes the Hellforge and a
 * god tier does, Cleaned or not. Every item of a save from before with `hf` and more than the cap its temper lines alone
 * give is marked once (forge.ts markGodTier, markGodTiers); the online server's saves go through the same mark. An older
 * build meets the save as a newer build's: online its page stops (A NEW BUILD IS OUT, and the release raises the
 * minimum build), offline it keeps the save aside whole (HOR-1252) and reads a marked item's Forge state as none (its
 * readForge refuses the key), its tempers off while it plays; this one puts the state back from the aside (bringNewerBack).
 * 24 (HOR-9177): no field changes shape, and the migration adds no step. The bump brings every online save through the
 * server's upgrade (serverRules.ts upgrade), which reads each item as a device's save is read (readItem), so a Krampus's
 * Horns made before its Blizzard and Holy Freeze is brought up to its row (items.ts upgradeOwnUnique), its tempers on the
 * lines they raised, as the changelog promises online too: online saves are read as they come otherwise, and kept the old
 * row. Until its account's next load (a run under way holds it), the old row stays legit (items.ts rollMatches, OWN_PAST).
 * An older build meets the save as a newer build's, as 23's: online its page stops (the release raises the minimum build).
 * 25 (HOR-9247, HELLFORGE_CLEAN_VERSION): Clean takes the Hellforge's marks off with the tempers, so a doubled item
 * Cleaned goes to the Hellforge again (the owner, 8 Dec). An item of a save from before that doubled and was Cleaned
 * holds the god tier's mark and no doubling: its marks are taken off once (forge.ts reopenCleaned, reopenCleanedItems),
 * the online server's saves through the same pass. No field changes shape. An older build meets the save as a newer
 * build's, as 23's (the release raises the minimum build): it would keep a Cleaned item's marks, and refuse it.
 * 26 (HOR-9458): the Charms window is 8×4 (itemGrid.ts CHARMS), where it was 5×4. No field changes shape, and a save from
 * before reads as it is, each charm on its cell. The bump is for the builds before, as 16's was for the stash's rows:
 * one meets a charm on the three new columns as a window its 5×4 can't lay out, so it meets the save as a newer
 * build's and keeps it aside whole (HOR-1252), and online its page stops (the release raises the minimum build).
 * 27 (2027-01-02): the stash has a Gems tab (`stashTabs.gems`), a 10×12 account-wide tab of jewels alone, and the
 * Horadric Codex stacks to 99 (`Item.count`). An older build reads the Gems tab as a tab id it doesn't know and drops
 * it, items and all; it keeps a version 27 save aside first, and this one brings its jewels back (DROPPED_BELOW). A
 * version 26 or older save reads as it is, with an empty Gems tab and single Codexes.
 */
export const SAVE_VERSION = 27;
/** The first version whose god tiers are marked (HOR-9015): an older save's are marked as it loads. */
export const GOD_TIER_VERSION = 23;
/** The first version whose Clean takes the god tier's mark off (HOR-9247): an older save's Cleaned items are unmarked as it loads. */
export const HELLFORGE_CLEAN_VERSION = 25;
/** The first version whose essences are kept off the grids (HOR-8315): an older save's stacks are moved in as it loads. */
export const ESSENCE_COUNT_VERSION = 21;
/** The version the tier boxes came with (HOR-8337, boxTiers): a save or code from before it is boxed as it's read. */
export const TIER_BOX_VERSION = 22;
/** The first version whose items hold to their own temper cap (HOR-7782): an older save's are trimmed as it loads. */
const FORGE_CAP_VERSION = 19;
const SLOTS: EquipSlot[] = ['weapon', 'head', 'amulet', 'shield', 'body', 'gloves', 'ring1', 'ring2', 'belt', 'boots'];
const CLASSES = Object.keys(CLASS_TREES) as ClassName[];
/** Every tab id a save may list: the shared tabs, the Gems tab, and a personal tab for each class. */
const STASH_TAB_IDS: readonly StashTabId[] = [...SHARED_TABS, GEMS_TAB, ...CLASSES];
/** The most items a tab may list: one a cell, plus a set's worth that a version 1 upgrade may put past its room. */
const MAX_TAB_ITEMS = STASH_COLS * STASH_ROWS + SLOTS.length;

/** The items `cls` sees on tab `tab` of the stash (HOR-405): its own personal tab, or a shared one. */
export function stashTab(save: Save, cls: ClassName, tab: StashTab): Item[] {
  return (save.stashTabs[tab === 'personal' ? cls : tab] ??= []);
}

/** Every item in the stash: each hero's personal tab, the shared ones and the Uniques tab (HOR-846). */
export function stashItems(save: Save): Item[] {
  return [...STASH_TAB_IDS.flatMap((id) => save.stashTabs[id] ?? []), ...(save.uniques ?? [])];
}

/** The tab of `cls`'s stash that `item` lies on, or null. */
export function stashTabOf(save: Save, cls: ClassName, item: Item): StashTab | null {
  return STASH_TABS.find((tab) => save.stashTabs[tab === 'personal' ? cls : tab]?.includes(item)) ?? null;
}

/**
 * The stash's tab that opens first for `cls`: the hero's personal tab, or with nothing on it the first shared tab
 * something lies on (an old save's stash, HOR-405), any of the six (HOR-7065); with none, the personal tab.
 */
export function firstStashTab(save: Save, cls: ClassName): StashTab {
  const has = (tab: StashTab) => stashTab(save, cls, tab).length > 0;
  return has('personal') ? 'personal' : (SHARED_TABS.find(has) ?? 'personal');
}

/** The items on `cls`'s grid `grid`: its inventory, its Charms window (HOR-1367), or a tab of the stash. */
export function gridItems(save: Save, cls: ClassName, grid: GridName): Item[] {
  if (grid === 'charms') return ((save.charmsByClass ??= {})[cls] ??= []);
  return grid === 'inventory' ? (save.inventoryByClass[cls] ??= []) : stashTab(save, cls, grid);
}

export function gridSize(grid: GridName): GridSize {
  return grid === 'inventory' ? INVENTORY : grid === 'charms' ? CHARMS : STASH;
}

/** The charms in `cls`'s Charms window (HOR-1367), as they lie; none while it's empty. */
export function charmsOf(save: Save, cls: ClassName): Item[] {
  return save.charmsByClass?.[cls] ?? [];
}

/**
 * Why `item` can't go into `cls`'s Charms window (HOR-1367), or null: only a charm goes in, and one Gheed's Fortune
 * (items.ts CARRY_ONE) at a time, `swap` being the item it would take the place of.
 */
export function charmRefusal(save: Save, cls: ClassName, item: Item, swap: Item | null = null): 'charm' | 'one' | null {
  if (!isCharm(item)) return 'charm';
  if (item.rarity === 'unique' && CARRY_ONE.has(item.name) && charmsOf(save, cls).some((other) => other !== swap && other !== item && other.rarity === 'unique' && other.name === item.name)) return 'one';
  return null;
}

/**
 * Gear handed back to `cls` (HOR-2347, a mercenary replaced at Kashya's): each item into the inventory's first free
 * cell, as D2 puts what's taken off a hireling, else the stash's tabs' (personal, then shared); with no room anywhere
 * it waits on the personal tab, shown once there's room (itemGrid.ts settle), never lost. Where it went: 'inventory',
 * 'stash' or 'both'; null for no gear.
 */
export function keepGear(save: Save, cls: ClassName, gear: Item[]): 'inventory' | 'stash' | 'both' | null {
  const places = new Set<'inventory' | 'stash'>();
  for (const item of gear) {
    delete item.at;
    let place: GridName | null = null;
    for (const grid of ['inventory', ...STASH_TABS] as GridName[]) {
      if (!gridAccepts(grid, item)) continue;
      const items = gridItems(save, cls, grid);
      const cell = roomFor(items, item, gridSize(grid));
      if (!cell) continue;
      put(items, item, cell);
      place = grid;
      break;
    }
    if (!place) stashTab(save, cls, 'personal').push(item);
    places.add(place === 'inventory' ? 'inventory' : 'stash');
  }
  return places.size === 2 ? 'both' : ([...places][0] ?? null);
}

/**
 * The stored save's Charms windows (HOR-1367) into `save`: each hero's charms, read as her inventory's are. What a
 * window can't hold (anything but a charm, a second Gheed's Fortune, an edited save's) goes to her personal tab, never
 * lost. True when something moved, so the save is written back.
 */
function readCharms(save: Save, raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  let moved = false;
  for (const cls of CLASSES) {
    const list = raw[cls];
    if (!Array.isArray(list)) continue;
    const charms: Item[] = [];
    for (const item of list.filter(isItem)) {
      if (charmRefusal({ ...save, charmsByClass: { [cls]: charms } }, cls, item)) {
        delete item.at;
        stashTab(save, cls, 'personal').push(item);
        moved = true;
      } else charms.push(item);
    }
    if (charms.length) (save.charmsByClass ??= {})[cls] = charms;
  }
  return moved;
}

/** A stored save that isn't JSON (or not a record): its text aside as it was, and the main menu told (HOR-591). */
function unreadableSave(text: string) {
  tell('save', unreadableSaveNote(setAside('unreadable', text, 'the save')));
}

/** A class's name as the player knows it ("Barbarian"). */
const heroName = (cls: ClassName) => ROSTER.find((entry) => entry.id === cls)?.name ?? cls;

const START_NAMES: Record<SnapshotStart, string> = { nightmare: 'Nightmare', hell: 'Hell', terror: 'the Terror tiers' };

/** What was kept aside as `name`, parsed; undefined with nothing there or nothing JSON. */
function parseAside(name: string): unknown {
  const text = readAside(name);
  if (text === null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** A kept hero's level and experience as stored, or null for anything that doesn't say them (anything can be aside). */
function standing(raw: unknown): { level: number; xp: number } | null {
  if (!isRecord(raw) || !isRecord(raw.run)) return null;
  const { level, xp } = raw.run;
  return isNumber(level) && isNumber(xp) ? { level, xp } : null;
}

/** Whether a kept hero standing at `a` is further along than one at `b`: a higher level, or as high with more experience. */
const furtherAlong = (a: { level: number; xp: number }, b: { level: number; xp: number }) => a.level > b.level || (a.level === b.level && a.xp > b.xp);

/**
 * `cls`'s stored version 9 kept hero for `start` that readSnapshot refused: aside as stored, and the main menu told. One
 * already aside there that stands further along stays instead (HOR-1601): the hero who stood in for a Terror hero set
 * aside (version 9's openPastHell), refused in turn, never takes her place there.
 */
function unreadableSnapshot(cls: ClassName, start: SnapshotStart, entry: unknown) {
  let text: string;
  try {
    text = JSON.stringify(entry) ?? String(entry);
  } catch {
    text = String(entry);
  }
  const name = snapshotAside(cls, start);
  const before = standing(parseAside(name));
  const now = standing(entry);
  const kept = before && (!now || furtherAlong(before, now)) ? true : setAside(name, text, `the ${cls}'s kept hero for ${start}`);
  tell(`snapshot:${cls}:${start}`, unreadableSnapshotNote(heroName(cls), START_NAMES[start], kept));
}

/**
 * `cls`'s stored bank (`kept`) or retired copy (`copy`) this version can't read (HOR-2240): aside as stored under
 * `name`, never dropped, and the main menu told. One already aside there that stands further along stays instead
 * (HOR-1601's rule).
 */
function unreadableHero(cls: ClassName, name: string, entry: unknown, copy = false) {
  let text: string;
  try {
    text = JSON.stringify(entry) ?? String(entry);
  } catch {
    text = String(entry);
  }
  const stand = (raw: unknown) => standing(copy && isRecord(raw) ? (raw.kept ?? raw.run) : raw);
  const before = stand(parseAside(name));
  const now = stand(entry);
  const kept = before && (!now || furtherAlong(before, now)) ? true : setAside(name, text, copy ? `a retired ${cls}` : `the ${cls}'s hero`);
  tell(`hero:${name}`, copy ? unreadableCopyNote(heroName(cls), kept) : unreadableHeroNote(heroName(cls), kept));
}

/** What `cls` has reached now (its difficulties, Baal slain, its ladder), for its hero retiring with it (HOR-2240). */
export function reachedNow(save: Save, cls: ClassName): Reached {
  const unlocked = save.unlocked[cls];
  const slain = save.baalSlain?.[cls];
  const record = terrorOf(save, cls);
  return { ...(unlocked && unlocked !== 'normal' && { unlocked }), ...(slain && { baalSlain: slain }), ...(record && { terror: ladderCopy(record) }) };
}

/**
 * A copy of `cls`'s hero found again (a bank set aside, HOR-1601's case): she is the hero if she stands further along
 * than the hero does now, the hero retiring whole; else she is retired. Never dropped.
 */
function placeCopy(save: Save, cls: ClassName, kept: SavedRun) {
  const hero = heroOf(save, cls);
  const now = hero?.run ?? hero?.kept;
  if (now && !furtherAlong(kept.run, now.run)) return addRetired(save, cls, [{ kept, reached: reachedNow(save, cls), why: 'migration' }]);
  if (hero && (hero.kept || hero.run)) addRetired(save, cls, [{ ...hero, reached: reachedNow(save, cls), why: 'migration' }]);
  // Her marks stay hers (HOR-2896): the restart's glow, for good, and her best tier. The copy is her too, further along.
  save.heroes = { ...save.heroes, [cls]: { kept, ...(hero?.glow && { glow: true as const }), ...(hero?.best !== undefined && { best: hero.best }), ...(hero?.tomes && { tomes: hero.tomes }), ...(hero?.unranked && { unranked: hero.unranked }) } };
}

/**
 * What an older version kept aside because it couldn't read it (HOR-591, HOR-1089), back in the save once this one can.
 * - A bank (this version's) or a kept hero (version 9's, by start): placed as the migration would (placeCopy), the hero
 *   if she stands further along (HOR-1601: a Terror hero set aside stood levels past the stand-in that played on).
 * - A saved run: the hero's run where she has none and it stands no lower than her bank; else a retired copy whose run
 *   plays out once. After her banks, so a run set aside with her own bank comes back with it (HOR-3172: 20261025.1 set
 *   both aside, and the run first left her bank retired at Akara, her next start after a death a new climb at level 1).
 * - A retired copy: retired again.
 * Each is read exactly as a stored one is. What came back: its aside names, for the caller to take out of aside once the
 * save holding them is written, so nothing returns twice and nothing is lost to a write that failed.
 */
function recoverAside(save: Save): string[] {
  const back: string[] = [];
  for (const cls of CLASSES) {
    for (const name of [...SNAPSHOT_STARTS.map((start) => snapshotAside(cls, start)), keptAside(cls)]) {
      const raw = parseAside(name);
      const kept = raw === undefined ? null : readKept(raw, cls);
      if (!kept) continue;
      placeCopy(save, cls, kept);
      tell(`back:${name}`, recoveredHeroNote(heroName(cls)));
      back.push(name);
    }
    const rawRun = parseAside(runAside(cls));
    const run = rawRun === undefined ? null : readSavedRun(rawRun, cls);
    if (run && runFits(save, cls, run)) {
      const kept = keptHero(save, cls);
      if (!savedRun(save, cls) && (!kept || !furtherAlong(kept.run, run.run))) ownHero(save, cls).run = run;
      else addRetired(save, cls, [{ run, reached: reachedNow(save, cls), why: 'migration', ...(run.run.terror === undefined && { playOut: true as const }) }]);
      tell(`back:run:${cls}`, recoveredRunNote(heroName(cls)));
      back.push(runAside(cls));
    }
    for (let n = 0; n < MAX_RETIRED; n++) {
      const raw = parseAside(retiredAside(cls, n));
      const copy = raw === undefined ? null : readRetiredHero(save, cls, raw, false);
      if (!copy) continue;
      addRetired(save, cls, [copy]);
      tell(`back:${retiredAside(cls, n)}`, recoveredHeroNote(heroName(cls)));
      back.push(retiredAside(cls, n));
    }
  }
  return back;
}

/** The aside key (saveTrouble.ts setAside) of a save a newer version wrote, as it was stored (HOR-1252). */
const NEWER_ASIDE = 'newer';

/**
 * A stored save from a newer version (HOR-1252): a rollback past a SAVE_VERSION bump, or an older desktop app. This
 * version reads it as its own and writes it back at once at its own version, dropping what it doesn't know (an item's
 * new fields: readItem keeps only its own). So it's kept aside first, whole and untouched, and the main menu told.
 * Played again by an older version later, the newest copy replaces it.
 */
function keepNewer(text: string) {
  tell('newer', newerSaveNote(setAside(NEWER_ASIDE, text, 'the save', `is from a newer version (${SAVE_VERSION} here)`)));
}

/** Whether a stored save's JSON record is an item, as rawItemPlaces finds one. */
const isRawItem = (value: Record<string, unknown>) => typeof value.id === 'string' && typeof value.base === 'string' && typeof value.rarity === 'string';

/** Every item in a stored save's JSON, wherever it lies (stash, inventory, worn, a saved run's or a kept hero's). */
function rawItems(value: unknown): Record<string, unknown>[] {
  return rawItemPlaces(value).map(({ item }) => item);
}

/** Every item in a stored save's JSON with where it lies: the keys down to it from the save. */
function rawItemPlaces(value: unknown, path: (string | number)[] = [], into: { item: Record<string, unknown>; path: (string | number)[] }[] = []) {
  if (Array.isArray(value)) value.forEach((entry, i) => rawItemPlaces(entry, [...path, i], into));
  else if (isRecord(value)) {
    if (isRawItem(value)) into.push({ item: value, path });
    else for (const [key, entry] of Object.entries(value)) rawItemPlaces(entry, [...path, key], into);
  }
  return into;
}

/**
 * The items an older version's readItem drops whole, by the version that brought them (HOR-2987): version 12's set
 * items (HOR-174), which a version 11 build has no rarity for. Version 11 keeps the Uniques tab as it is (a field it
 * doesn't know), so only what lies elsewhere goes. Or that it cuts, by where it lay (`path`, the keys down to it).
 */
const DROPPED_BELOW: { version: number; dropped: (item: Record<string, unknown>, path: (string | number)[]) => boolean }[] = [
  { version: 12, dropped: (item) => item.rarity === 'set' },
  // HOR-1367: a charm, on a base version 12 hasn't got; its Charms window it keeps as it is.
  { version: 13, dropped: (item) => item.type === 'charm' },
  // HOR-180: a runeword, a rarity version 13 hasn't got.
  { version: 14, dropped: (item) => item.rarity === 'runeword' },
  // HOR-6177: an item past the 110 a tab of version 14's lists (its MAX_TAB_ITEMS, on 10 rows), which it cuts.
  { version: 16, dropped: (_, path) => path[0] === 'stashTabs' && Number(path[2]) >= STASH_COLS * STASH_ROWS_BEFORE + SLOTS.length },
  // HOR-7065: an item on a shared tab past version 17's three, whose ids it doesn't know and drops whole.
  { version: 18, dropped: (_, path) => path[0] === 'stashTabs' && NEW_SHARED_TABS.includes(path[1] as SharedTab) },
  // 2027-01-02: an item on the Gems tab, a tab id a version 26 build doesn't know and drops whole.
  { version: 27, dropped: (_, path) => path[0] === 'stashTabs' && path[1] === GEMS_TAB },
];

/**
 * What a newer version's save (kept aside by keepNewer) held that an older version dropped as it played it, back in
 * `raw`, the stored save, once this version reads that newer one: each item still in the save, found by its id, gets
 * back the fields the older version left off it, and each item it dropped whole (DROPPED_BELOW: a set item) goes back
 * where it lay (putNewerBack). The older version's play stands: what it changed, sold or found stays as it is, and
 * nothing else it no longer has comes back. `back` is true when the stored save is the one an older version wrote over
 * the aside, so it's written again and the aside dropped; an aside still newer than this version waits. `loose`: the
 * items with no place left where they lay, for the shared stash once it's read.
 */
function bringNewerBack(raw: Record<string, unknown>): { back: boolean; loose: unknown[] } {
  const none = { back: false, loose: [] };
  const text = readAside(NEWER_ASIDE);
  if (text === null) return none;
  let newer: unknown;
  try {
    newer = JSON.parse(text);
  } catch {
    return none;
  }
  if (!isRecord(newer) || !isNumber(newer.version) || newer.version > SAVE_VERSION) return none;
  // Written since by a version as new as the aside's: nothing was dropped since, so the aside just goes.
  if (isNumber(raw.version) && raw.version >= newer.version) return { back: true, loose: [] };
  const places = rawItemPlaces(newer);
  const kept = new Map(places.map(({ item }) => [item.id as string, item]));
  let back = false;
  const stored = rawItems(raw);
  for (const item of stored) {
    const was = kept.get(item.id as string);
    if (!was) continue;
    for (const [key, value] of Object.entries(was)) {
      if (key in item) continue;
      item[key] = value;
      back = true;
    }
  }
  const olderVersion = isNumber(raw.version) ? raw.version : 0;
  const dropped = DROPPED_BELOW.filter((d) => olderVersion < d.version && (newer as Record<string, unknown>).version as number >= d.version);
  const there = new Set(stored.map((item) => item.id));
  const loose: unknown[] = [];
  for (const { item, path } of places) {
    if (there.has(item.id) || !dropped.some((d) => d.dropped(item, path))) continue;
    if (!putNewerBack(raw, newer, path, item)) loose.push(item);
    back = true;
  }
  if (waresBack(raw, newer)) back = true;
  if (olderVersion < SIEGE_RUN_VERSION && (newer.version as number) >= SIEGE_RUN_VERSION && siegeRunBack(raw, newer)) back = true;
  if (olderVersion < WARLOCK_VERSION && (newer.version as number) >= WARLOCK_VERSION && warlockBack(raw, newer, loose)) back = true;
  if (back) tell('newer:back', NEWER_BACK_NOTE);
  laddersBack(raw, newer);
  return { back: true, loose };
}

/**
 * An item an older version dropped whole back in `raw` where it lay in `newer` (HOR-2987): on its slot if it's still
 * free (the hero's, a mercenary's, the hand), or in its list (a stash tab with room, an inventory, which the save's
 * grids settle as it loads). Its list or slot record is made again if the older version left it off for being empty,
 * with the newer one's other fields (the hand's hero and origin); a place further gone (a mercenary since dismissed)
 * isn't. False when it has no place there.
 */
function putNewerBack(raw: Record<string, unknown>, newer: Record<string, unknown>, path: (string | number)[], item: Record<string, unknown>): boolean {
  const key = path[path.length - 1];
  let at: unknown = raw;
  let was: unknown = newer;
  for (const [depth, step] of path.slice(0, -1).entries()) {
    const container = (at as Record<string | number, unknown>)[step];
    was = (was as Record<string | number, unknown>)[step];
    if (container === undefined && depth === path.length - 2 && (isRecord(at) || Array.isArray(at))) {
      // The list or slot record itself, left off for being empty: made again, without the newer one's other items.
      const made = Array.isArray(was) ? [] : Object.fromEntries(Object.entries(was as Record<string, unknown>).filter(([, v]) => rawItems(v).length === 0));
      (at as Record<string | number, unknown>)[step] = made;
      at = made;
      continue;
    }
    if (!isRecord(container) && !Array.isArray(container)) return false;
    at = container;
  }
  const copy = JSON.parse(JSON.stringify(item)) as Record<string, unknown>;
  if (Array.isArray(at)) {
    if (path[0] === 'stashTabs' && at.length >= MAX_TAB_ITEMS) return false;
    at.push(copy);
    return true;
  }
  if (!isRecord(at) || at[key as string] !== undefined) return false;
  at[key as string] = copy;
  return true;
}

/**
 * The first version a save with D2R's Warlock carries (HOR-4429, SAVE_VERSION 26 with HOR-9458): a build before it
 * knows only the seven classes, so it keeps the save aside (keepNewer) and drops all of the Warlock's as it plays it.
 */
const WARLOCK_VERSION = 26;

/**
 * The Warlock's, back in `raw` from the newer save kept aside (bringNewerBack) after a build before WARLOCK_VERSION
 * played it (a rollback): each class-keyed record of his (his hero, gear, bag, charms, hirelings, tab, life and climb
 * records, wherever a record is keyed by class) where the older build has none, his fallen in Hardcore, and each item of
 * his (warlockSave.ts hasWarlock) it dropped from where it lay, the shared stash and the Uniques tab. The older build
 * can't play him, so what the aside holds of his is still his; nothing it changed of the seven classes is touched.
 * Items with no place left go to `loose`. True when anything came back.
 */
function warlockBack(raw: Record<string, unknown>, newer: Record<string, unknown>, loose: unknown[]): boolean {
  let back = false;
  const walk = (from: Record<string, unknown>, into: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(from)) {
      if (key === WARLOCK) {
        if (into[key] === undefined) {
          into[key] = JSON.parse(JSON.stringify(value));
          back = true;
        }
        continue;
      }
      // An item is the items' pass below, never a record keyed by class.
      if (!isRecord(value) || isRawItem(value)) continue;
      if (into[key] === undefined) {
        // The record itself, dropped by the older build for holding nothing it knows: made again with his alone.
        const made: Record<string, unknown> = {};
        walk(value, made);
        if (Object.keys(made).length) into[key] = made;
      } else if (isRecord(into[key])) walk(value, into[key] as Record<string, unknown>);
    }
  };
  walk(newer, raw);
  if (Array.isArray(newer.fallen)) {
    const fallen = Array.isArray(raw.fallen) ? raw.fallen : [];
    const there = new Set(fallen.filter(isRecord).map((f) => f.hero));
    const his = newer.fallen.filter((f) => isRecord(f) && f.cls === WARLOCK && !there.has(f.hero));
    if (his.length) {
      // Newest first, as addFallen keeps them.
      raw.fallen = [...fallen, ...his].sort((a, b) => Number((b as Record<string, unknown>).at ?? 0) - Number((a as Record<string, unknown>).at ?? 0));
      back = true;
    }
  }
  const there = new Set(rawItems(raw).map((item) => item.id));
  for (const { item, path } of rawItemPlaces(newer)) {
    if (there.has(item.id) || !hasWarlock(item)) continue;
    if (!putNewerBack(raw, newer, path, item)) loose.push(item);
    back = true;
  }
  return back;
}

/** The version whose saved runs of The Siege a build before it drops the Siege from (HOR-8244, SAVE_VERSION 20). */
const SIEGE_RUN_VERSION = 20;

/** `value` as JSON with every record's keys in order: two saves' fields compared whatever order they were written in. */
const sortedJson = (value: unknown): string =>
  JSON.stringify(value, (_k, v: unknown) => (isRecord(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

/**
 * A saved run of The Siege's own counters (resume.ts RunCounters.siege: its clock, acts, depth and boons) an older build
 * dropped from a newer save it read (HOR-8244), back from the newer save kept aside: the build before the endgame read
 * a saved run through its readSavedRun, which knew no `siege`, and wrote it back as a plain continued Hell run. Back
 * only where her stored run is the aside's in every other field, so the older build left it unplayed; one it played on
 * (CONTINUE) stays as its play left it. True when any came back.
 */
function siegeRunBack(raw: Record<string, unknown>, newer: Record<string, unknown>): boolean {
  if (!isRecord(raw.heroes) || !isRecord(newer.heroes)) return false;
  let back = false;
  for (const [cls, hero] of Object.entries(newer.heroes)) {
    const run = isRecord(hero) ? hero.run : undefined;
    if (!isRecord(run) || !isRecord(run.run) || !isRecord(run.run.siege)) continue;
    const mine = (raw.heroes as Record<string, unknown>)[cls];
    const stored = isRecord(mine) ? mine.run : undefined;
    if (!isRecord(stored) || !isRecord(stored.run) || 'siege' in stored.run) continue;
    const { siege, ...counters } = run.run;
    if (sortedJson(stored) !== sortedJson({ ...run, run: counters })) continue;
    stored.run.siege = siege;
    back = true;
  }
  return back;
}

/**
 * Charsi's wares an older build dropped from a newer save it played (HOR-2820), back from the newer save kept aside:
 * every build before HOR-2820's read only the wares it sold, so one from before Charsi's new wares wrote the save back
 * without them, and only them. A ware (or its ranks past the maximum) the stored save has no count of at all gets the
 * aside's; one it has stays as the older build left it, as its play stands. A stored save with no ranks at all is a
 * START OVER's, and gets none back. True when any came back.
 */
function waresBack(raw: Record<string, unknown>, newer: Record<string, unknown>): boolean {
  if (!isRecord(raw.ranks) || Object.keys(raw.ranks).length === 0 || !isRecord(newer.ranks)) return false;
  let back = false;
  const restore = (stored: Record<string, unknown>, was: Record<string, unknown>) => {
    for (const [id, n] of Object.entries(was)) {
      if (!WARE_ID.test(id) || id in Object.prototype || Object.hasOwn(stored, id) || !isNumber(n) || n < 1) continue;
      stored[id] = n;
      back = true;
    }
  };
  restore(raw.ranks, newer.ranks);
  if (isRecord(newer.extraRanks)) {
    if (!isRecord(raw.extraRanks)) raw.extraRanks = {};
    restore(raw.extraRanks as Record<string, unknown>, newer.extraRanks);
  }
  return back;
}

/**
 * The Terror ladders a version 9 build dropped from a version 10 save it played (HOR-1252, HOR-2240), back from the
 * newer save kept aside: version 9 refuses a ladder whose best stands past the tier open, as a death in the tiers leaves
 * it since HOR-2240 (terror.ts tierLost), and drops it, and it counts the one hero's tier run under way, which it can't
 * see, as a death (rerolling its offer). A class whose version 10 hero the older build kept (`heroes`, a field it didn't
 * know: START OVER and an import drop it, and the ladder with it) gets the newer ladder back, unless the older build
 * climbed its own past it.
 */
function laddersBack(raw: Record<string, unknown>, newer: Record<string, unknown>) {
  if (!isRecord(newer.terror) || !isRecord(raw.heroes)) return;
  const stored = isRecord(raw.terror) ? raw.terror : {};
  const tier = (record: unknown, key: 'open' | 'best') => (isRecord(record) && isNumber(record[key]) ? record[key] : 0);
  for (const cls of CLASSES) {
    const was = newer.terror[cls];
    const now = stored[cls];
    if (!isRecord(was) || !Object.hasOwn(raw.heroes, cls)) continue;
    if (isRecord(now) && (tier(now, 'open') > tier(was, 'open') || tier(now, 'best') > tier(was, 'best'))) continue;
    stored[cls] = JSON.parse(JSON.stringify(was));
    raw.terror = stored;
  }
}

function unreadableRun(cls: ClassName, entry: unknown) {
  let text: string;
  try {
    text = JSON.stringify(entry) ?? String(entry);
  } catch {
    text = String(entry);
  }
  const kept = setAside(runAside(cls), text, `the ${cls}'s saved run`);
  tell(`run:${cls}`, unreadableRunNote(heroName(cls), kept));
}

/**
 * The desktop app's copies of the save outside Chromium (HOR-2418, desktop/saveCopy.ts), the last first, then the launch
 * before's: none on the website. An app whose preload has only `saveCopy` gives that one.
 */
function desktopCopies(): string[] {
  try {
    const app = (globalThis as { d2app?: { saveCopies?(): string[]; saveCopy?(): string | null } }).d2app;
    const texts = app?.saveCopies ? app.saveCopies() : [app?.saveCopy?.()];
    return Array.isArray(texts) ? texts.filter((text): text is string => typeof text === 'string' && text !== '') : [];
  } catch {
    return [];
  }
}

/**
 * The stored save's text read (`raw`, its JSON parsed: undefined where it isn't JSON), and why a copy may take its place
 * (HOR-2418, HOR-2928, HOR-7269): `none`, no save at all; `unreadable`, text that isn't a save's JSON, kept aside
 * before a copy replaces it (HOR-591, HOR-6705); `empty`, in Softcore, a save of this version holding nothing that no
 * START OVER wrote: what a page writes as it opens with no save when no copy came back (IndexedDB slower than its wait,
 * or 20261028.1's record that wasn't a copy, HOR-5633), which hid the copies from every page after it. Null: a save
 * to keep.
 */
function storedSave(text: string | null): { raw: unknown; why: 'none' | 'unreadable' | 'empty' | null } {
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : null;
  } catch {
    return { raw: undefined, why: 'unreadable' };
  }
  if (raw === null) return { raw, why: 'none' };
  if (!isRecord(raw)) return { raw, why: 'unreadable' };
  const empty = !hardcore() && rawEmpty(raw) && readKey(saveKeys().beforeFreshStart) === null;
  return { raw, why: empty ? 'empty' : null };
}

/** What the diagnostics say the stored save was, as a copy took its place (storedSave's `why`). */
const COPY_OVER = { none: 'had none', unreadable: "had one that couldn't be read", empty: 'had one holding nothing' } as const;

/** localStorage's `key`, or null where it has none or can't be read. */
function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * The desktop app's copy to play in place of the stored save (`why`, storedSave's): the first with progress, the
 * last or the launch before's (HOR-7269: a fresh launch's last copy held nothing, the launch before's the real save);
 * with no save at all and none with progress, the last as before; over a stored save, only one with progress.
 */
function desktopCopy(why: 'none' | 'unreadable' | 'empty'): string | null {
  const copies = desktopCopies().filter((text) => {
    try {
      return isRecord(JSON.parse(text));
    } catch {
      return false;
    }
  });
  const played = copies.find((text) => !storedEmpty(text));
  return played ?? (why === 'none' ? (copies[0] ?? null) : null);
}

/**
 * On the website, with no save in localStorage, one that can't be read or a fresh one no START OVER wrote (storedSave):
 * the newest backup copy written back (HOR-2928, webCopy.ts), and the main menu told, as the game opens and before
 * anything reads the save. True once it's back.
 */
export async function restoreWebCopy(): Promise<boolean> {
  let stored: string | null;
  try {
    stored = localStorage.getItem(saveKey());
  } catch {
    return false;
  }
  const { why } = storedSave(stored);
  if (why === null) return false;
  const text = await newestCopy();
  if (!text) return false;
  try {
    // The stored save as it was when the copy was asked for, else it's left as it is; one that can't be read is kept
    // aside first, as loadSave keeps it (HOR-591).
    if (!isRecord(JSON.parse(text)) || localStorage.getItem(saveKey()) !== stored) return false;
    if (why === 'unreadable' && stored) unreadableSave(stored);
    localStorage.setItem(saveKey(), text);
  } catch {
    return false;
  }
  // Hardcore's generation (HOR-3539): the copy can lag the save it was made from, so it's lifted, never marked restored.
  if (hardcore()) notePlayedBack();
  tell('copy', WEB_COPY_BACK_NOTE);
  diagnostics.note('warn', `save: localStorage ${COPY_OVER[why]}; played back from the browser's backup copy`);
  return true;
}

/**
 * The save, upgraded to the current version. `lastClass` is the class played last (the remembered pick): a version 1
 * save's shared gear goes on it, and any piece it can't use onto a class that can, so nothing is lost.
 */
export function loadSave(lastClass: ClassName): Save {
  // An online page's save is the server's, never the device's (HOR-7088).
  if (saveStore) return saveStore.load();
  let text: string | null;
  try {
    text = localStorage.getItem(saveKey());
  } catch {
    // Blocked storage just plays without one (its first write says so).
    return newSave();
  }
  const stored = storedSave(text);
  let raw = stored.raw;
  // An unreadable save is set aside before the next save replaces it, and the main menu says so (HOR-591).
  if (stored.why === 'unreadable') unreadableSave(text!);
  // No save in the desktop app, one that can't be read (HOR-6705), or one holding nothing that no START OVER wrote
  // (HOR-7269): its copy outside Chromium, if it has one (HOR-2418, desktop/saveCopy.ts). Softcore's alone (HOR-3532).
  const copy = stored.why && !hardcore() ? desktopCopy(stored.why) : null;
  const fromCopy = copy !== null;
  if (copy !== null) {
    text = copy;
    raw = JSON.parse(copy);
  }
  if (!isRecord(raw)) return newSave();
  // Changed outside the game (HOR-2866): read before anything below touches it. One from before the seal gets the rule
  // checks once it's read.
  const broken = sealBroken(raw);
  const unsealed = sealState(raw) === 'none';
  if (fromCopy) {
    tell('copy', COPY_BACK_NOTE);
    diagnostics.note('warn', `save: localStorage ${COPY_OVER[stored.why!]}; played back from the desktop app's copy`);
  }
  // A newer version's save is kept aside whole before this one reads it and writes it back as its own (HOR-1252); a
  // version that reads it brings back what an older one dropped.
  let newerBack = false;
  let newerLoose: unknown[] = [];
  if (isNumber(raw.version) && raw.version > SAVE_VERSION) keepNewer(text!);
  else ({ back: newerBack, loose: newerLoose } = bringNewerBack(raw));
  // D2R's Warlock (HOR-4429): a game without the Warlock plays the save and writes nothing (writeSave), so it stays
  // whole for a game that has the Warlock. Writing what this game read would drop the Warlock's hero, records and items.
  if (!warlockInstalled && hasWarlock(raw)) {
    holdForWarlock();
    tell('d2r', WARLOCK_HELD_NOTE);
  }
  // The migration itself (upgradeSave), the online server's too (HOR-7765); the seal's and Hardcore's marks are the
  // device's, made at their place in it.
  const upgraded = upgradeSave(raw, { lastClass, hc: hardcore(), newerLoose, mark: (save) => markOnDevice(save, raw.mode, broken, unsealed) });
  const { save } = upgraded;
  // Upgraded saves are written straight back, so the shared set lands on the class picked when the upgrade happened.
  if (upgraded.changed || newerBack || fromCopy) {
    if (writeSave(save)) for (const name of [...upgraded.recovered, ...(newerBack ? [NEWER_ASIDE] : [])]) dropAside(name);
  }
  return save;
}

/** How upgradeSave reads a stored save: the device's (loadSave) or the online server's (serverRules.ts upgrade, HOR-7765). */
export interface UpgradeOptions {
  /** The class played last: a version 1 save's shared gear goes on it. */
  lastClass: ClassName;
  /** Whether the save is Hardcore's, which keeps its own records (its dead, its generation, its lives). */
  hc: boolean;
  /** Items a newer version's save held that an older one dropped, with no place left where they lay (bringNewerBack). */
  newerLoose?: unknown[];
  /**
   * The device's marks, at their place in the upgrade (after the items are read, before the ladders): a broken seal's,
   * Hardcore's graves. True where it changed the save. None on the server, which keeps no seal.
   */
  mark?: (save: Save) => boolean;
}

/**
 * Every item of `save` (`held`: its stash, Uniques tab, inventories, Charms windows, worn gear and weapon sets put away)
 * and its mercenaries' gear and Charsi's Buy Back page, each brought to its own temper cap (HOR-7782, forge.ts
 * trimItemForge): how many were trimmed. The shops' wares are never tempered.
 */
function trimForges(save: Save, held: readonly (Item | undefined)[]): number {
  const mercs = Object.values(save.mercs ?? {}).flatMap((kept) => Object.values(kept?.hired ?? {}).flatMap((record) => gearOf(record)));
  const items = new Set([...held, ...mercs, ...(save.sold ?? []).map((s) => s.item)].filter((item): item is Item => !!item));
  let trimmed = 0;
  for (const item of items) {
    const before = JSON.stringify(item.forge ?? null);
    trimItemForge(item);
    if (JSON.stringify(item.forge ?? null) !== before) trimmed++;
  }
  return trimmed;
}

/**
 * Every item trimForges reads (`held`, its mercenaries' gear, Charsi's Buy Back page) with its god tier marked (HOR-9015,
 * forge.ts markGodTier): how many were marked.
 */
function markGodTiers(save: Save, held: readonly (Item | undefined)[]): number {
  let marked = 0;
  for (const item of forgedItems(save, held)) if (markGodTier(item)) marked++;
  return marked;
}

/** The items a Forge migration reads: `held`, the save's mercenaries' gear and Charsi's Buy Back page, each once. */
function forgedItems(save: Save, held: readonly (Item | undefined)[]): Set<Item> {
  const mercs = Object.values(save.mercs ?? {}).flatMap((kept) => Object.values(kept?.hired ?? {}).flatMap((record) => gearOf(record)));
  return new Set([...held, ...mercs, ...(save.sold ?? []).map((s) => s.item)].filter((item): item is Item => !!item));
}

/**
 * Every item markGodTiers reads with its Hellforge opened again where it doubled and was Cleaned before HOR-9247
 * (forge.ts reopenCleaned): how many were.
 */
function reopenCleanedItems(save: Save, held: readonly (Item | undefined)[]): number {
  let opened = 0;
  for (const item of forgedItems(save, held)) if (reopenCleaned(item)) opened++;
  return opened;
}

/**
 * `raw`, a stored save, read and brought up to SAVE_VERSION (HOR-7765): every field read as this version reads it, each
 * version's step run, what an older version kept aside and this one reads put back (recoverAside), and what this one
 * can't read kept aside (saveTrouble.ts setAside: the device's storage, or the server's, withAsides). The one migration:
 * loadSave runs it on the device's save, the online server's account object on the save it holds. Nothing here reads
 * or writes the save's own storage. `changed`: what it read differs from what was stored, so it's written back;
 * `recovered`: the asides it put back, for the caller to drop once it's written. `raw` may be changed as it's read.
 */
export function upgradeSave(raw: Record<string, unknown>, options: UpgradeOptions): { save: Save; changed: boolean; recovered: string[] } {
  const { lastClass, hc, newerLoose = [], mark } = options;
  // Fields this version doesn't know are kept as they are; version 2's one best time becomes Normal's, version 3's
  // shared inventory the stash, and version 5's stash its first shared tab (HOR-405).
  // The cow level's fields (HOR-215) and her Buy Back page (HOR-261) are read below, not kept as they are. Each class's
  // best level (HOR-175) held its gear's Required Level; gear is held to the run's level now (HOR-451): it's dropped.
  const {
    equipped: shared,
    bestTime: normalBest,
    inventory: sharedBag,
    cursor,
    baalSlain,
    wirtsLeg,
    cowPortals,
    continuedBest,
    sold,
    bestLevels,
    runs,
    snapshots,
    heroes,
    retired,
    oneHeroNote,
    underway,
    extraRanks,
    imbues,
    imbueByClass,
    inventoryHinted,
    waypointFound,
    wandererNamed,
    betaNoted,
    keptNoted,
    freshStartOffered,
    terror,
    siege,
    resets,
    paidResets,
    mercs,
    hireOpen,
    cain,
    searchAsked,
    redraftsRepaired,
    redraftEvolutionsRepaired,
    thiefDry,
    skillMods,
    codexDry,
    autoSell,
    lootFilter,
    leaderboard,
    climbs,
    chase,
    chaseSpent,
    clones,
    sojSold,
    sojLedger,
    pandemonium,
    pandemoniumDone,
    essences,
    born,
    wavesRestart: restartMark,
    tierBoxes: boxMark,
    light,
    christmas,
    christmasGift,
    stash: oldStash,
    stashTabs,
    uniques,
    // The seal was read above (HOR-2866); a write seals the save anew.
    seal: _seal,
    // Which save it says it is (HOR-3532): the page's mode decides (loadSave's markOnDevice), the server's its own.
    mode: _mode,
    fallen,
    gen,
    lives,
    lifeOut,
    lifeCalls,
    beltBought,
    akaraByClass,
    gearRested,
    weaponSets,
    gearSets,
    buildKept,
    ...rest
  } = raw;
  const save: Save = { ...rest, ...emptySave(hc) };
  // Hardcore's dead (HOR-3537), strictly, into a Hardcore save alone: Softcore's has none.
  const fallenRead = save.mode === 'hc' ? readFallen(fallen) : undefined;
  if (fallenRead) save.fallen = fallenRead;
  // Hardcore's generation (HOR-3539, graves.ts), a whole count, into a Hardcore save alone.
  if (save.mode === 'hc' && Number.isSafeInteger(gen) && (gen as number) > 0) save.gen = gen as number;
  // Hardcore's life records and its deaths waiting for the service (HOR-3540, hcLife.ts), as they make sense, into a
  // Hardcore save alone.
  const livesRead = save.mode === 'hc' ? readLives(lives) : undefined;
  if (livesRead) save.lives = livesRead;
  const outRead = save.mode === 'hc' ? readLifeOut(lifeOut) : undefined;
  if (outRead) save.lifeOut = outRead;
  const callsRead = save.mode === 'hc' ? readLifeCalls(lifeCalls) : undefined;
  if (callsRead) save.lifeCalls = callsRead;
  // The hirelings (HOR-1680), as far as they make sense: what doesn't is dropped, never the save.
  const mercsRead = readMercs(mercs, CLASSES, readItem);
  if (mercsRead) save.mercs = mercsRead;
  const openRead = readHireOpen(hireOpen);
  if (openRead) save.hireOpen = openRead;
  // The build from before each hero's last re-draft (HOR-7957), as it makes sense.
  const keptRead = readBuildKept(buildKept);
  if (keptRead) save.buildKept = keptRead;
  // Akara's free resets taken (HOR-1127).
  const resetsRead = readResets(resets);
  if (resetsRead) save.resets = resetsRead;
  const paidRead = readPaidResets(paidResets);
  if (paidRead) save.paidResets = paidRead;
  // Cain's quests (HOR-1633): what of the record makes sense; the rest is dropped.
  const cainRead = readCain(cain, CLASSES);
  if (cainRead) save.cain = cainRead;
  // Akara's word of the Search for Cain (HOR-1634), as it makes sense.
  const asked = readAsked(searchAsked);
  if (asked) save.searchAsked = asked;
  if (redraftsRepaired === true) save.redraftsRepaired = true;
  if (redraftEvolutionsRepaired === true) save.redraftEvolutionsRepaired = true;
  // The runs since a treasure thief (HOR-2552): a count, or none.
  const dry = readThiefDry(thiefDry);
  if (dry) save.thiefDry = dry;
  // Skill modifiers (HOR-2581), as far as they make sense.
  const modsRead = readModRecords(skillMods, CLASSES);
  if (modsRead) save.skillMods = modsRead;
  if (isDryCount(codexDry)) save.codexDry = codexDry;
  if (inventoryHinted === true) save.inventoryHinted = true;
  if (waypointFound === true) save.waypointFound = true;
  if (wandererNamed === true) save.wandererNamed = true;
  // The LOOT FILTER (HOR-1641): the lines this version knows; else AUTO SELL's setting from before it (HOR-1265), or off.
  const filter = readLootFilter(lootFilter) ?? fromAutoSell(autoSell);
  if (filter) save.lootFilter = filter;
  // The leaderboard's identity (HOR-2716), as it makes sense.
  const identity = readLeaderboardIdentity(leaderboard);
  if (identity) save.leaderboard = identity;
  // The climb records (HOR-3060) and the save's birth, as they make sense; the rest is dropped, never the save.
  const climbsRead = readClimbs(climbs);
  if (climbsRead) save.climbs = climbsRead;
  // The chase ledger's entries (HOR-6135), as they make sense.
  const chaseRead = readChase(chase);
  if (chaseRead) save.chase = chaseRead;
  const spentRead = readChaseSpent(chaseSpent);
  if (spentRead) save.chaseSpent = spentRead;
  // The Diablo Clones waiting and the Stones of Jordan sold (HOR-406), as they make sense.
  const clonesRead = readClones(clones, CLASSES);
  if (clonesRead) save.clones = clonesRead;
  const soldRead = readSojSold(sojSold);
  if (soldRead) save.sojSold = soldRead;
  if (sojLedger === true) save.sojLedger = true;
  // The keys and organs (HOR-6157), as they make sense.
  const pandemoniumRead = readPandemonium(pandemonium);
  if (pandemoniumRead) save.pandemonium = pandemoniumRead;
  const doneRead = readPandemoniumDone(pandemoniumDone);
  if (doneRead) save.pandemoniumDone = doneRead;
  // The essences' count (HOR-8315), as it makes sense; what isn't an essence goes to the shared stash below, never lost.
  const essencesRead = readEssences(essences);
  if (essencesRead.essences) save.essences = essencesRead.essences;
  const bornRead = readBorn(born);
  if (bornRead) save.born = bornRead;
  // The waves' restart has run (HOR-3097): never again.
  const restartRead = readWavesRestart(restartMark);
  if (restartRead) save.wavesRestart = restartRead;
  // The tier boxes have run (HOR-8337): never again.
  const boxRead = readTierBoxes(boxMark);
  if (boxRead) save.tierBoxes = boxRead;
  // The Shattered Light (HOR-3194), as it makes sense; the rest is dropped, never the save.
  const lightRead = readLight(light, CLASSES);
  if (lightRead) save.light = lightRead;
  // The Stolen Presents (HOR-9089), the same way.
  const christmasRead = readChristmas(christmas);
  if (christmasRead) save.christmas = christmasRead;
  // And the day of the tree's last present (HOR-9090).
  const giftRead = readGiftDay(christmasGift);
  if (giftRead !== undefined) save.christmasGift = giftRead;
  // Akara's potions for the next run's belt (HOR-3298), as they make sense.
  const boughtRead = readBeltBought(beltBought, CLASSES);
  if (boughtRead) save.beltBought = boughtRead;
  // The gear's skills the player rested (HOR-4539).
  const restedRead = readGearRested(gearRested, CLASSES);
  if (restedRead) save.gearRested = restedRead;
  // Each class's weapon set put away (HOR-5670), as it makes sense: what isn't an item is dropped, never the save.
  const setsRead = readStoredSets(weaponSets, CLASSES);
  if (setsRead) save.weaponSets = setsRead;
  // Each hero's gear sets (HOR-8608), as they make sense: an id that isn't one is dropped, never the save.
  const gearSetsRead = readGearSets(gearSets);
  if (gearSetsRead) save.gearSets = gearSetsRead;
  // The developer's note (HOR-514) and the kept hero's (HOR-532): read, or not yet; anything else is dropped.
  if (betaNoted === true) save.betaNoted = true;
  if (keptNoted === true) save.keptNoted = true;
  if (isNumber(raw.gold)) save.gold = raw.gold;
  if (isRecord(raw.ranks)) save.ranks = readRanks(raw.ranks);
  // Charsi's ranks past the maximum and her Imbues (HOR-380), as a save code's are; her bases to imbue as her stock.
  readEndless(save, extraRanks, imbues);
  readImbueBases(save, imbueByClass);
  if (isNumber(normalBest)) save.bestTimes.normal = normalBest;
  if (isRecord(raw.bestTimes)) save.bestTimes = readBestTimes(raw.bestTimes);
  // A continued run's best times (HOR-375), apart from a fresh run's.
  if (isRecord(continuedBest)) readContinuedBest(save, continuedBest);
  if (isRecord(raw.unlocked)) save.unlocked = readUnlocked(raw.unlocked);
  // What of the cow level's fields makes sense; the rest is dropped. The heroes the old field says carry Wirt's Leg get
  // it into their inventories once those are read (HOR-376).
  const legs: ClassName[] = [];
  readCows(save, { baalSlain, wirtsLeg, cowPortals }, false, legs);
  // Her Buy Back page (HOR-261), read as a save code's gear is; what isn't an item of a known hero is dropped.
  readSold(save, sold, false);
  // The Terror tiers (HOR-558), before the saved runs and heroes that go by them; what makes no sense is dropped.
  const tiers = readTerror(terror, CLASSES, false);
  if (tiers.terror) save.terror = tiers.terror;
  // The Siege's records (HOR-8155), as they make sense.
  const sieges = readSiege(siege, CLASSES, false);
  if (sieges.siege) save.siege = sieges.siege;
  let repaired = false;
  let redrafts = false;
  if (isNumber(raw.version) && raw.version >= 10) {
    // Each class's one hero and its retired copies (HOR-2240), read as a save code's are; what this version can't read
    // is kept aside for one that can.
    readHeroes(save, heroes, false);
    readRetired(save, retired, false);
    readOneHeroNote(save, oneHeroNote);
    // Heroes re-drafted with no evolution (HOR-2302), by this version's builds before it: their free resets back.
    redrafts = repairRedrafts(save, null);
  } else {
    // A version 9 save's saved runs (HOR-314) and kept heroes (HOR-465), read as they always were (what this version
    // can't start kept aside), repaired as they always were, then folded into one hero a class (HOR-2275).
    const runsRead = readRuns(save, runs, false).runs;
    const kept = readSnapshots(snapshots, false).snapshots;
    // Kept heroes' old banishes, which locked cards out of Akara's re-draft (HOR-1405).
    repaired = repairKeptBanished(save, kept);
    // Kept heroes re-drafted wrongly (HOR-2066), or with no evolution (HOR-2302): their free reset back.
    redrafts = repairRedrafts(save, kept);
    // A version 10 save an older version played over (HOR-1252), which keeps fields it doesn't know as they are: its
    // heroes and retired copies are read too, and its hero is one more copy, so none is lost.
    readHeroes(save, heroes, false);
    readRetired(save, retired, false);
    migrateHeroes(save, runsRead, kept);
  }
  // What an older version kept aside and this one can read, back in place (HOR-1089).
  const recovered = recoverAside(save);
  // A ladder an older build restarted or swapped: what its hero has climbed since (HOR-2512).
  climbedSince(save, terror);
  // The run under way (HOR-324), if it makes sense; restockLeft settles one left there.
  readUnderway(save, underway);
  // The stash's tabs (HOR-405), each item read as a save code's is; what makes no sense of them is dropped, and an item
  // off its grid or over another takes the first free cell.
  const tabsRead = readStashTabs(save, stashTabs, false);
  // The Uniques tab (HOR-846): what isn't one of D2's uniques, or a second of one, goes to the shared tabs, never lost.
  const uniquesRead = readUniques(save, uniques, false);
  // What an older version dropped whole and has no place left where it lay: the shared stash (HOR-2987).
  for (const value of newerLoose) {
    const item = readItem(value);
    if (item) stashShared(save, item);
  }
  for (const item of essencesRead.strays) stashShared(save, item);
  // Version 5's one stash every hero shared, the first shared tab now, its items on the cells they had.
  if (Array.isArray(oldStash)) oldStashInto(save, oldStash.slice(0, MAX_OLD_STASH).flatMap((value) => readItem(value) ?? []));
  if (isRecord(raw.inventoryByClass)) {
    for (const cls of CLASSES) {
      const bag = raw.inventoryByClass[cls];
      if (Array.isArray(bag)) save.inventoryByClass[cls] = bag.filter(isItem);
    }
  }
  // The Charms windows (HOR-1367): what isn't a charm, or is a second Gheed's Fortune, goes to the hero's personal tab.
  const charmsMoved = readCharms(save, raw.charmsByClass);
  giveLegs(save, legs);
  let jewelsMoved = false;
  if (isRecord(raw.equippedByClass)) {
    for (const cls of CLASSES) {
      const set = raw.equippedByClass[cls];
      if (!isRecord(set)) continue;
      save.equippedByClass[cls] = readEquipped(set);
      // A jewel a right-click wore in a slot no doll draws (HOR-6142, 20261103.1) comes off into her personal tab.
      for (const jewel of wornJewels(set)) {
        stashTab(save, cls, 'personal').push(jewel);
        jewelsMoved = true;
      }
    }
  }
  if (isRecord(raw.stockByClass)) {
    for (const cls of CLASSES) {
      const stock = raw.stockByClass[cls];
      if (Array.isArray(stock)) save.stockByClass[cls] = stock.slice(0, STOCK_SIZE).flatMap((item) => readItem(item) ?? []);
    }
  }
  // Akara's caster weapons (HOR-3298), read as Charsi's stock is.
  if (isRecord(akaraByClass)) {
    const read: NonNullable<Save['akaraByClass']> = {};
    for (const cls of CLASSES) {
      const stock = akaraByClass[cls];
      if (Array.isArray(stock)) read[cls] = stock.slice(0, AKARA_STOCK).flatMap((item) => readItem(item) ?? []);
    }
    if (Object.keys(read).length) save.akaraByClass = read;
  }
  // Her gamble's bases are plain ones; an offer with none left to show rolls anew.
  if (isRecord(raw.gambleByClass)) {
    for (const cls of CLASSES) {
      const offer = raw.gambleByClass[cls];
      const bases = Array.isArray(offer) ? offer.slice(0, GAMBLE_SIZE).flatMap((item) => readItem(item) ?? []) : [];
      const plain = bases.filter((item) => item.rarity === 'normal');
      if (plain.length > 0) save.gambleByClass[cls] = plain;
    }
  }
  if (isRecord(shared)) migrateShared(save, readEquipped(shared), lastClass);
  // Version 3's shared inventory (or one an older copy of the game wrote beside a stash) goes into the stash.
  if (Array.isArray(sharedBag)) stashAll(save, sharedBag.filter(isItem), lastClass);
  // An item left in the hand (a reload with it picked up) goes back where it came from.
  const held = readHeld(cursor, lastClass);
  if (held) {
    save.cursor = held;
    putBack(save);
  }
  // A save from before the essences' count (HOR-8315): every essence stack on a grid or in the hand moved into it, once.
  const essencesMoved = (!isNumber(raw.version) || raw.version < ESSENCE_COUNT_VERSION) && moveEssencesIn(save) > 0;
  // Each grid as it lies, its items' cells kept: a save from before HOR-181 is packed as it always was, once, and its
  // items keep those cells from then on.
  const placed = (items: Item[]) => items.map((item) => item.at && `${item.at.x},${item.at.y}`).join();
  const grids = [
    ...STASH_TAB_IDS.flatMap((id) => {
      const items = save.stashTabs[id];
      return items ? [{ items, size: STASH }] : [];
    }),
    ...Object.values(save.inventoryByClass).map((items) => ({ items: items ?? [], size: INVENTORY })),
    ...Object.values(save.charmsByClass ?? {}).map((items) => ({ items: items ?? [], size: CHARMS })),
  ];
  // The fresh start's offer (HOR-1053) is for a save with something to start over from. Only a save with nothing in it
  // is born now: one with items was made before, and they're older (HOR-3060's birth stamped it as it loaded).
  if (freshStartOffered === true || !hasProgress(save)) offered(save, !hasProgress(save));
  const before = grids.map(({ items }) => placed(items));
  for (const { items, size } of grids) settle(items, size);
  const moved = grids.some(({ items }, i) => placed(items) !== before[i]);
  // Uniques from before HOR-164 roll their D2 properties now (kept, so they don't roll anew next time), and every
  // unique works out what its properties do again.
  // The weapon sets put away too (HOR-5670): items as any other.
  const worn = [...Object.values(save.equippedByClass).flatMap((set) => Object.values(set ?? {})), ...putAwayItems(save)];
  const carried = [...Object.values(save.inventoryByClass), ...Object.values(save.charmsByClass ?? {})].flatMap((bag) => bag ?? []);
  const rolled = [...stashItems(save), ...carried, ...worn].filter((item) => upgradeItem(item)).length > 0;
  // An older version's items past their own temper cap (HOR-7782): trimmed once, their essences owed back on them.
  const trimmed = (!isNumber(raw.version) || raw.version < FORGE_CAP_VERSION) && trimForges(save, [...stashItems(save), ...carried, ...worn]) > 0;
  // An older version's god tiers (HOR-9015): marked once, after the trim, which keeps a god tier at twice its cap.
  const godsMarked = (!isNumber(raw.version) || raw.version < GOD_TIER_VERSION) && markGodTiers(save, [...stashItems(save), ...carried, ...worn]) > 0;
  // An older version's doubled items Cleaned since (HOR-9247): opened to the Hellforge again once, after the mark.
  const reopened = (!isNumber(raw.version) || raw.version < HELLFORGE_CLEAN_VERSION) && reopenCleanedItems(save, [...stashItems(save), ...carried, ...worn]) > 0;
  // The device's marks (loadSave's markOnDevice): the seal's and Hardcore's.
  const deviceMarked = mark ? mark(save) : false;
  // Ladders from before the Terror waves (HOR-3067), with no `waves` mark: their heroes climb again from tier 1
  // (HOR-3097), once a save ever (its mark, Save.wavesRestart). Written back at once, the mark with it.
  const unmarked = !save.wavesRestart;
  const wavesRestart = restartTiers(save);
  if (wavesRestart) tell('terror:waves', TERROR_RESTART_NOTE);
  const marked = unmarked && !!save.wavesRestart;
  // Every ladder past T250 into its box (HOR-8337, the Terror tier curve), on a save from before them, once (and never
  // where their mark says they've run): after the waves' restart, whose ladders start at tier 1, under every box.
  // Written back at once, at this version, with the mark where they moved anything.
  const boxed = !isNumber(raw.version) || raw.version < TIER_BOX_VERSION ? boxTiers(save) : null;
  tellTierBoxes(boxed);
  // Each class in the tiers has its climb record (HOR-3060): a hero from before the chain gets one now, claiming her
  // climb; one behind what an older build cleared starts again. Written with the save's next write.
  syncClimbs(save);
  const changed = deviceMarked || marked || boxed !== null || !isNumber(raw.version) || raw.version < SAVE_VERSION || rolled || !!held || moved || charmsMoved || jewelsMoved || legs.length > 0 || tabsRead.changed || uniquesRead.changed || oldStash !== undefined || recovered.length > 0 || repaired || redrafts || trimmed || godsMarked || reopened || essencesMoved || essencesRead.strays.length > 0;
  return { save, changed, recovered };
}

/**
 * The device's marks on a save it loads (HOR-2866, HOR-3532, HOR-3539), at their place in upgradeSave: one changed
 * outside the game (`broken`: its seal; `unsealed`: from before the seal, holding what no play gives) or the other
 * mode's in this one's place (`mode`, what it says) marked edited for good; Hardcore's graves and generation on its
 * heroes. True where the save changed, so it's written back.
 */
function markOnDevice(save: Save, mode: unknown, broken: boolean, unsealed: boolean): boolean {
  // A save changed outside the game, or one from before the seal holding what no play gives, is marked edited for good
  // (HOR-2866): it plays on, and its runs never reach the leaderboard.
  // So is the other mode's save in this one's place (HOR-3532): only a hand copying a key puts it there.
  const foreign = hardcore() ? mode !== 'hc' : mode !== undefined;
  const changed = broken || foreign || (unsealed && markProblems(save).length > 0);
  const why = broken ? ['its seal'] : foreign ? [`a save that says ${String(mode ?? 'softcore')} in ${saveMode()}'s place`] : changed ? markProblems(save) : [];
  // Hardcore's (HOR-3539) marks its heroes, not the save: the graves beside it first (buryGraved), so a hero who died
  // is dead whatever the save says; then every hero living when its seal broke, edited for good, and every one living
  // in a save below the generation the stores hold (copied back), restored for good. The save itself plays on, and a
  // hero made afterwards is clean. One the game played back from its own backup copy is lifted, never marked.
  const hc = hardcore() && save.mode === 'hc';
  let hcChanged = false;
  if (hc) {
    hcChanged = buryGraved(save).length > 0;
    if (changed) {
      diagnostics.note('warn', `save: edited outside the game (${why.join('; ').slice(0, 300)})`);
      markUnranked(save, 'edited');
      // Written back at once, sealed afresh: the heroes living now carry the mark, and the next load reads a whole seal.
      hcChanged = true;
    }
    // The save's own mark is Softcore's (a Softcore save copied into Hardcore's place brings one): here the heroes'.
    if (save.leaderboard?.edited) {
      const { edited: _e, rechecked: _r, ...identity } = save.leaderboard;
      save.leaderboard = identity;
      hcChanged = true;
    }
    const highest = gravesHeld().gen;
    if ((save.gen ?? 0) < highest) {
      if (!playedBack()) markUnranked(save, 'restored');
      diagnostics.note('warn', `save: generation ${save.gen ?? 0} below the ${highest} beside it${playedBack() ? ', played back from the backup copy' : ': copied back'}`);
      save.gen = highest;
      hcChanged = true;
    }
    loadedGen(save.gen ?? 0);
  }
  const edited = !hc && !save.leaderboard?.edited && changed;
  if (edited) markEdited(save, why);
  // A save an older build marked edited for its late Terror items alone (past level 1,000, which its reader refused,
  // HOR-2879) is checked once more as it loads, as a change of gear checks it (legitAgain): legit again if nothing worn
  // and no build fails. Once: a mark this build makes stays the player's to clear.
  const rechecked = !edited && !!save.leaderboard?.edited && !save.leaderboard.rechecked;
  if (rechecked) {
    save.leaderboard = { ...save.leaderboard, rechecked: true };
    legitAgain(save);
  }
  return edited || hcChanged || rechecked;
}

/** What no play gives in `save` (saveCheck.ts), worked out once a save object. */
const problemsOf = new WeakMap<Save, string[]>();
const markProblems = (save: Save) => {
  let found = problemsOf.get(save);
  if (!found) problemsOf.set(save, (found = saveProblems(save)));
  return found;
};

/** Marks `save` edited (HOR-2866, Save.leaderboard.edited), with what told it in the diagnostics a report carries. */
export function markEdited(save: Save, why: readonly string[]) {
  // Rechecked already: only a mark an older build made gets loadSave's one check again (HOR-2879).
  save.leaderboard = { ...save.leaderboard, edited: true, rechecked: true };
  // Its chase ledger's entries (HOR-6135) go, never trusted again: an editor could have written in the finds of what he
  // added, and legitAgain clears the mark, never them.
  delete save.chase;
  diagnostics.note('warn', `save: edited outside the game (${why.join('; ').slice(0, 300)})`);
}

/**
 * An edited save made legit again (HOR-2926, the owner: "a re-draft + removing not legit items, makes the char
 * legit"): once no hero's build and nothing a hero or her mercenary wears fails a rule check (saveCheck.ts
 * editedBlockers), its mark goes, even a broken seal's, and the save written next is sealed afresh (writeSave), so
 * its runs are sent. Game asks after Akara's re-draft and whenever worn gear changes. What no check can see (gold under
 * the cap, Charsi's ranks, quest marks, an item with legal rolls and no seed) stays, as on a save from before the seal.
 * True when the mark went.
 */
export function legitAgain(save: Save): boolean {
  // Hardcore's marks are its heroes', for good (HOR-3539, Hero.unranked): nothing here clears one.
  if (save.mode === 'hc' || !save.leaderboard?.edited || editedBlockers(save).length > 0) return false;
  const { edited: _, ...rest } = save.leaderboard;
  save.leaderboard = rest;
  diagnostics.note('note', 'save: legit again (re-drafted, or its marked gear taken off), sealed afresh');
  return true;
}

/**
 * A save made now, as a new player's (none stored, one that couldn't be read, or START OVER's): empty, and in Hardcore
 * with what crosses from Softcore's stored save as Hardcore's is made (HOR-3532, docs/design/2026-10-26-hardcore.md
 * "Nothing crosses"): the leaderboard's player id and name, so a player is one player on the board, and the LOOT
 * FILTER, a convenience copied as it's made. Nothing else: no gold, no ranks, Cain in Tristram. Softcore's is read,
 * never written.
 */
function newSave(): Save {
  const save = offered(emptySave());
  if (!hardcore()) return save;
  // At the generation beside it (HOR-3539, graves.ts), so its first write is past every one the stores hold and the
  // heroes made in it are never read as copied back. It has none living to mark.
  const highest = gravesHeld().gen;
  if (highest > 0) save.gen = highest;
  loadedGen(highest);
  const softcore = storedRaw(saveKeys('softcore').save);
  if (!softcore) return save;
  const identity = readLeaderboardIdentity(softcore.leaderboard);
  const shared = { ...(identity?.id && { id: identity.id }), ...(identity?.name && { name: identity.name }) };
  if (Object.keys(shared).length) save.leaderboard = shared;
  const filter = readLootFilter(softcore.lootFilter) ?? fromAutoSell(softcore.autoSell);
  if (filter) save.lootFilter = filter;
  return save;
}

/** The JSON object stored under `key`, as stored; null with none, storage off, or text that isn't one. */
function storedRaw(key: string): Record<string, unknown> | null {
  try {
    const text = localStorage.getItem(key);
    const raw: unknown = text ? JSON.parse(text) : null;
    return isRecord(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * The leaderboard's player id and name, shared by the two saves (HOR-3532): `save`'s, into the other mode's stored save
 * as well, whenever this one makes its id (the first run sent) or is renamed in the board's panel. The other save keeps
 * every other field as it is, its own id where it has one; it's written only where its seal is whole (saveSeal.ts), so
 * this never seals a save changed outside the game, and only where the id or name changes. True once it's written.
 */
export function shareIdentity(save: Save): boolean {
  const key = saveKeys(otherMode(saveMode())).save;
  const raw = storedRaw(key);
  if (!raw || sealState(raw) !== 'sealed') return false;
  const { id, name } = save.leaderboard ?? {};
  const theirs = readLeaderboardIdentity(raw.leaderboard) ?? {};
  const next: LeaderboardIdentity = { ...theirs, ...(!theirs.id && id && { id }) };
  if (name) next.name = name;
  else delete next.name;
  if (next.id === theirs.id && next.name === theirs.name) return false;
  // The identity's own field, in its place in the other save's JSON: everything else as it was.
  const { seal: _seal, ...rest } = raw;
  try {
    localStorage.setItem(key, sealedJson({ ...rest, leaderboard: { ...(isRecord(raw.leaderboard) ? raw.leaderboard : {}), ...next, ...(!next.name && { name: undefined }) } }));
    return true;
  } catch {
    return false;
  }
}

/** `save`, with the fresh start's offer (HOR-1053) behind it; `born`, a save made now, with nothing in it yet. */
function offered(save: Save, born = true): Save {
  save.freshStartOffered = true;
  // A save this build makes knows its birth (HOR-3060): no item in it is older.
  if (born) save.born ??= Math.floor(Date.now() / 1000);
  return save;
}

/**
 * Whether `save` holds anything a fresh start would take (HOR-1053): gold, Charsi's ranks or Imbues, a best time or an
 * open difficulty, a run, a hero kept past Baal, a Terror tier, or an item worn, carried or stashed. Charsi's stock and
 * gamble are hers, not the player's.
 */
export function hasProgress(save: Save): boolean {
  const any = (record: object | undefined) => !!record && Object.values(record).some((value) => value !== undefined);
  const items = (lists: object) => Object.values(lists).some((list) => (Array.isArray(list) ? list.length > 0 : any(list)));
  return (
    save.gold > 0 ||
    Object.values(save.ranks).some((rank) => (rank ?? 0) > 0) ||
    Object.values(save.extraRanks ?? {}).some((rank) => (rank ?? 0) > 0) ||
    (save.imbues ?? 0) > 0 ||
    Object.values(save.bestTimes).some((time) => time > 0) ||
    any(save.unlocked) ||
    any(save.baalSlain) ||
    any(save.heroes) ||
    any(save.retired) ||
    any(save.terror) ||
    !!save.cain ||
    !!save.light ||
    !!save.christmas ||
    !!save.underway ||
    !!save.cursor ||
    items(save.stashTabs) ||
    !!save.uniques?.length ||
    items(save.inventoryByClass) ||
    items(save.charmsByClass ?? {}) ||
    items(save.equippedByClass) ||
    putAwayItems(save).length > 0
  );
}

/** Where a fresh start (HOR-1053) keeps Softcore's save it wipes, untouched, in case it's ever wanted back. */
export const BEFORE_FRESH_START_KEY = saveKeys('softcore').beforeFreshStart;

/**
 * Whether this device's save has D2R's Warlock where the game has none (HOR-4429): the save loadSave holds, or the one
 * stored now (localStorage's, else the desktop app's copy as loadSave would play it back), read whatever the page has
 * loaded yet (COPY TO OFFLINE's copy is taken before loadSave runs, main.ts). START OVER, Replace and COPY TO OFFLINE
 * replace no such save: only a game with the Warlock does, so nothing of the Warlock's is ever written over, whatever
 * storage can keep (Codex reviews 5 and 6). False on an online page, whose save is the server's.
 */
export function warlockKept(): boolean {
  return warlockInstalled || saveStore ? false : warlockHeld() || storedWarlockSave() !== null;
}

/**
 * The stored save with D2R's Warlock, whole, as loadSave reads it (localStorage's, else the desktop app's copy), on a
 * game without the Warlock; null where it has none, or the game has the Warlock, or the page is online.
 */
function storedWarlockSave(): Record<string, unknown> | null {
  if (warlockInstalled || saveStore) return null;
  let text: string | null;
  try {
    text = localStorage.getItem(saveKey());
  } catch {
    return null;
  }
  const stored = storedSave(text);
  let raw = stored.raw;
  if (stored.why && !hardcore()) {
    const copy = desktopCopy(stored.why);
    if (copy !== null) raw = JSON.parse(copy);
  }
  return isRecord(raw) && hasWarlock(raw) ? raw : null;
}


/**
 * The fresh start (HOR-1053, and SAVES' START OVER, HOR-1220, HOR-7547): the stored save kept aside under
 * BEFORE_FRESH_START_KEY (Hardcore's under its own, HOR-3532: each mode's START OVER is its own), then written over by an
 * empty one, at once, the desktop app's copy on disk too. A save with nothing in it (START OVER again before anything
 * was played) leaves the copy an earlier one kept. False where storage refused the new save. The caller reloads the
 * page, so nothing of the old save stays in memory.
 * Hardcore's buries every living hero first (HOR-3537, hardcoreDeath.ts buryAll, the caller's), so it's never a way
 * out of a bad spot on the board: `fallen`, the save's dead with them, go on into the new one. Softcore's has none.
 */
export function startOver(fallen?: readonly FallenHero[], lifeOut?: readonly HcDeathRecord[], lifeCalls?: readonly LifeCallOut[]): boolean {
  // A save with the Warlock on a game without the Warlock: never wiped here (the caller checks first, before any burial).
  if (warlockKept()) return false;
  const aside = saveKeys().beforeFreshStart;
  let kept = true;
  try {
    const text = localStorage.getItem(saveKey());
    if (text && !(storedEmpty(text) && localStorage.getItem(aside) !== null)) localStorage.setItem(aside, text);
  } catch {
    // Full or blocked: the player asked for it, so the wipe goes on without the copy.
    kept = false;
  }
  // Hardcore's is made anew as a new Hardcore save is (newSave): the shared player id and name, and the LOOT FILTER, come
  // back from Softcore's, so a player stays one player on the board (HOR-3532). Softcore's is empty, as ever.
  const fresh = newSave();
  if (fresh.mode === 'hc' && fallen?.length) fresh.fallen = [...fallen];
  // Their deaths waiting for the service too (HOR-3540): the ladder hears of each.
  if (fresh.mode === 'hc' && lifeOut?.length) fresh.lifeOut = [...lifeOut];
  // And the calls before them (HOR-4673): a run's check-in reaches it before her death.
  if (fresh.mode === 'hc' && lifeCalls?.length) fresh.lifeCalls = [...lifeCalls];
  const written = writeSave(fresh, true);
  // No room for the copy (HOR-8266: a full store): the key still says a START OVER wrote the fresh save, held empty
  // and so small it fits once the fresh save took the old one's room, or the next page plays the website's backup copy
  // back over it (storedSave, restoreWebCopy). One already there is kept.
  if (!kept && written) {
    try {
      if (localStorage.getItem(aside) === null) localStorage.setItem(aside, '');
    } catch {
      // Still no room: nothing more to do.
    }
  }
  return written;
}

/** Where SAVES' Import (HOR-1247) keeps the save it replaces, untouched, in case it's ever wanted back. */
export const BEFORE_IMPORT_KEY = saveKeys('softcore').beforeImport;

/**
 * SAVES' Replace (HOR-1247): `save`, read from a code or a file, in place of the stored one, at once (the desktop app's
 * copy on disk too). The stored save is kept aside under BEFORE_IMPORT_KEY first, as the fresh start keeps the one it
 * wipes: a code pasted by mistake (last week's file, a phone's older copy) took the player's progress for good. Only the
 * last one replaced is kept. False where storage refused the imported save, and always in Hardcore, which imports
 * nothing (HOR-3532).
 */
export function importSave(save: Save): boolean {
  if (hardcore()) return false;
  // A save with the Warlock on a game without the Warlock: never replaced here (readSaveCode refuses a code with the
  // Warlock where the game has none, too).
  if (warlockKept()) return false;
  try {
    const text = localStorage.getItem(saveKey());
    if (text) localStorage.setItem(BEFORE_IMPORT_KEY, text);
  } catch {
    // Full or blocked: the player confirmed the replace, so it goes on without the copy.
  }
  // Its leaderboard runs say it came in by an import (HOR-2716): a note on them, not a flag.
  save.leaderboard = { ...save.leaderboard, imported: true };
  return writeSave(save, true);
}

/**
 * COPY TO OFFLINE (HOR-8632, online/copyOffline.ts): `raw`, an online save as the server sent it, in place of this
 * page's own offline save, at once. The page's mode must be the save's (Softcore's for Softcore's, Hardcore's for
 * Hardcore's): false otherwise, or where storage refused it. Read as loadSave reads a stored save (upgradeSave), with
 * none of the device's edited marks (the server played every change through the game's own actions, and keeps no
 * seal), then sealed. The save it replaces is kept aside first under the mode's before-import key, as an import keeps
 * one. In Hardcore its generation starts past the graves' (graves.ts), so no hero of it reads as copied back.
 */
export function adoptOnlineCopy(raw: Record<string, unknown>, lastClass: ClassName): boolean {
  if (saveStore || (raw.mode === 'hc') !== hardcore()) return false;
  // An account that plays D2R's Warlock, copied by a game without the Warlock (HOR-4429): never written here, where it
  // would lose the Warlock's part. Any other copy replaces the save on purpose: a held save's hold ends (loadSave).
  if (!warlockInstalled && hasWarlock(raw)) return false;
  // Nor in place of a save with the Warlock, read as stored: this runs before loadSave on its page (main.ts takeCopy).
  if (warlockKept()) return false;
  const hc = hardcore();
  const { save } = upgradeSave(raw, {
    lastClass,
    hc,
    mark: (read) => {
      if (!hc) return false;
      buryGraved(read);
      read.gen = Math.max(read.gen ?? 0, gravesHeld().gen);
      return true;
    },
  });
  save.fromOnline = true;
  try {
    const text = localStorage.getItem(saveKey());
    if (text) localStorage.setItem(saveKeys().beforeImport, text);
  } catch {
    // Full or blocked: the player confirmed the replace, so it goes on without the copy.
  }
  return writeSave(save, true);
}

/**
 * What `mode`'s offline save on this device holds, for COPY TO OFFLINE to say what it replaces (HOR-8632); null where
 * there's none, or one holding nothing a fresh start would take. One that can't be read counts as held, at zero.
 */
export function offlineHeld(mode: SaveMode): ReturnType<typeof saveSummary> | null {
  let text: string | null;
  try {
    text = localStorage.getItem(saveKeys(mode, true).save);
  } catch {
    return null;
  }
  if (!text || storedEmpty(text)) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw)) throw new Error();
    const save = { ...emptySave(mode === 'hardcore'), ...raw } as Save;
    return hasProgress(save) ? saveSummary(save) : null;
  } catch {
    return { gold: 0, upgrades: 0, gear: 0, bestTime: 0 };
  }
}

/**
 * Whether a stored save's text is one of this version holding nothing a fresh start would take (hasProgress), read as
 * stored: anything else (an older version, a field of the wrong kind, text that isn't JSON) counts as something.
 */
function storedEmpty(text: string): boolean {
  try {
    return rawEmpty(JSON.parse(text));
  } catch {
    return false;
  }
}

/** storedEmpty, of a stored save's JSON already parsed. */
function rawEmpty(raw: unknown): boolean {
  return isRecord(raw) && raw.version === SAVE_VERSION && !hasProgress({ ...emptySave(), ...raw } as Save);
}

/**
 * An online save made now (HOR-7088): empty, as a new player's offline save is, born `born` (seconds) and in Hardcore
 * marked so. The server's account object makes it at an account's first sign-in; nothing crosses from the device's.
 */
export function freshSave(hc: boolean, born: number): Save {
  return { ...emptySave(hc), freshStartOffered: true, born };
}

/**
 * Where an online page's save lives (HOR-7088, src/game/online/onlinePage.ts): the game's copy, in memory, which the
 * server's answers keep. While it's set, loadSave reads it and writeSave hands the save to it: nothing of an online
 * save is ever written to this device's storage.
 */
export interface SaveStore {
  load(): Save;
  write(save: Save): void;
}

let saveStore: SaveStore | null = null;

/** The page's save from `store` from now on (an online page's), or the device's again with null (tests). */
export function useSaveStore(store: SaveStore | null) {
  saveStore = store;
}

function emptySave(hc = hardcore()): Save {
  return {
    version: SAVE_VERSION,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: {},
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    // Hardcore's says so (HOR-3532), under the seal.
    ...(hc && { mode: 'hc' as const }),
  };
}

/** Whether a record's own keys are all difficulties. */
const onlyDifficulties = (raw: Record<string, unknown>) => Object.keys(raw).every((key) => isDifficulty(key));

/** A continued run's best times (HOR-375): each difficulty's a positive number, the rest left out. */
function readContinuedBest(save: Save, raw: Record<string, unknown>) {
  const times: NonNullable<Save['continuedBest']> = {};
  for (const d of DIFFICULTIES) {
    const time = raw[d];
    if (isNumber(time) && time > 0) times[d] = time;
  }
  if (Object.keys(times).length) save.continuedBest = times;
}

/** Best times as non-negative numbers, 0 where missing or unreadable. */
function readBestTimes(raw: Record<string, unknown>): Save['bestTimes'] {
  const times = emptySave().bestTimes;
  for (const d of DIFFICULTIES) {
    const time = raw[d];
    if (isNumber(time) && time > 0) times[d] = time;
  }
  return times;
}

/** Akara's word of the Search for Cain (HOR-1634): a known difficulty for each known class; anything else is dropped. */
/**
 * Save.thiefDry as stored (HOR-2552), or 0 for none or what makes no sense. At most a run past where the chance is
 * certain (thief.ts thiefChance), with room to spare.
 */
function readThiefDry(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw <= MAX_THIEF_DRY ? raw : 0;
}
const MAX_THIEF_DRY = 1000;

function readAsked(raw: unknown): Save['searchAsked'] {
  if (!isRecord(raw)) return undefined;
  const asked: NonNullable<Save['searchAsked']> = {};
  for (const cls of CLASSES) {
    const d = raw[cls];
    if (isDifficulty(d)) asked[cls] = d;
  }
  return Object.keys(asked).length ? asked : undefined;
}

/** Each class's unlocked difficulty, past Normal; anything else is dropped (Normal is always open). */
function readUnlocked(raw: Record<string, unknown>): Save['unlocked'] {
  const unlocked: Save['unlocked'] = {};
  for (const cls of CLASSES) {
    const d = raw[cls];
    if (isDifficulty(d) && d !== 'normal') unlocked[cls] = d;
  }
  return unlocked;
}

/**
 * The Secret Cow Level's fields (HOR-215) onto `save`, whose `unlocked` is in already: Baal's kills as a difficulty by
 * class, Wirt's Leg as a list of classes, the open cow portals as difficulties by class, each one Baal has fallen on
 * (baalSlainOn). Classes this version doesn't know are passed over, as everywhere in the save. A stored save keeps what
 * makes sense of them; an imported one (`strict`) is refused over anything this version wouldn't have written.
 */
function readCows(save: Save, raw: { baalSlain?: unknown; wirtsLeg?: unknown; cowPortals?: unknown }, strict: boolean, legs: ClassName[]): string | null {
  const { baalSlain, wirtsLeg, cowPortals } = raw;
  if (baalSlain !== undefined) {
    if (!isRecord(baalSlain)) {
      if (strict) return NOT_A_SAVE;
    } else {
      const slain: NonNullable<Save['baalSlain']> = {};
      for (const cls of CLASSES) {
        const d = baalSlain[cls];
        if (isDifficulty(d)) slain[cls] = d;
        else if (d !== undefined && strict) return NOT_A_SAVE;
      }
      if (Object.keys(slain).length) save.baalSlain = slain;
    }
  }
  if (wirtsLeg !== undefined) {
    if (!Array.isArray(wirtsLeg) || (strict && wirtsLeg.length > CLASSES.length)) {
      if (strict) return NOT_A_SAVE;
    } else {
      for (const cls of wirtsLeg) {
        if (CLASSES.includes(cls) && !legs.includes(cls)) legs.push(cls);
        else if (strict) return NOT_A_SAVE;
      }
    }
  }
  if (cowPortals !== undefined) {
    if (!isRecord(cowPortals)) {
      if (strict) return NOT_A_SAVE;
    } else {
      for (const cls of CLASSES) {
        const list = cowPortals[cls];
        if (list === undefined) continue;
        if (!Array.isArray(list) || (strict && list.length > DIFFICULTIES.length)) {
          if (strict) return NOT_A_SAVE;
          continue;
        }
        const difficulties: Difficulty[] = [];
        for (const d of list) {
          if (isDifficulty(d) && !difficulties.includes(d) && baalSlainOn(save, cls, d)) difficulties.push(d);
          else if (strict) return NOT_A_SAVE;
        }
        // The leg the transmute took comes back (HOR-375): the portal is where Griswold falls now.
        if (difficulties.length && !legs.includes(cls)) legs.push(cls);
      }
    }
  }
  return null;
}

/**
 * Saves from before HOR-376 kept Wirt's Leg as the classes carrying one: each of those heroes gets the item in its
 * inventory, at the first free cell (or waiting for one, itemGrid.ts settle), unless it has one already.
 */
function giveLegs(save: Save, classes: ClassName[]) {
  for (const cls of classes) {
    const bag = (save.inventoryByClass[cls] ??= []);
    if (!bag.some(isWirtsLeg)) bag.push(wirtsLeg());
  }
}

/**
 * Whether `cls` has slain Baal on `d` (HOR-215): on it or a harder one by `baalSlain`, or on one below the difficulty
 * it has opened, which only a kill of Baal opens.
 */
export function baalSlainOn(save: Save, cls: ClassName, d: Difficulty): boolean {
  const slain = save.baalSlain?.[cls];
  const opened = save.unlocked[cls];
  const hardest = Math.max(slain ? DIFFICULTIES.indexOf(slain) : -1, opened ? DIFFICULTIES.indexOf(opened) - 1 : -1);
  return DIFFICULTIES.indexOf(d) <= hardest;
}

/** Baal has fallen to `cls` on `d` (HOR-215): its hardest kill, if harder than any before. */
export function slayBaal(save: Save, cls: ClassName, d: Difficulty) {
  const slain = save.baalSlain?.[cls];
  if (!slain || DIFFICULTIES.indexOf(d) > DIFFICULTIES.indexOf(slain)) save.baalSlain = { ...save.baalSlain, [cls]: d };
}

/**
 * A run's time on `d` as a best time (HOR-375): a fresh run's, all of `time`, on `bestTimes`, which Charsi's stock and
 * gamble go by; a run continued into `d` (`continuedAt`, the world time it went on at: past Baal, or a saved hero's
 * start, HOR-465) from then on, apart on `continuedBest`.
 */
export function recordBestTime(save: Save, d: Difficulty, time: number, continuedAt: number | null) {
  const onD = timeOnDifficulty(time, continuedAt);
  if (continuedAt === null) save.bestTimes[d] = Math.max(save.bestTimes[d], onD);
  else save.continuedBest = { ...save.continuedBest, [d]: Math.max(save.continuedBest?.[d] ?? 0, onD) };
}

/**
 * A run's time on its difficulty, the clock its best time counts (HOR-509): all of `time` for a fresh run, the time
 * since `continuedAt` for one continued past Baal or a saved hero's start. The death and victory screens say this one.
 */
export function timeOnDifficulty(time: number, continuedAt: number | null) {
  return time - (continuedAt ?? 0);
}

/** The best time on `d` of the kind of run that is ending (HOR-488): a fresh run's, or a continued one's (0 if none yet). */
export function bestTimeFor(save: Save, d: Difficulty, continued: boolean): number {
  return continued ? (save.continuedBest?.[d] ?? 0) : save.bestTimes[d];
}

/** The difficulties `cls` may pick: Normal, and those it has opened. */
export function unlockedDifficulties(save: Save, cls: ClassName): Difficulty[] {
  return difficultiesUpTo(save.unlocked[cls] ?? 'normal');
}

/**
 * Baal is dead on `d`: `cls` opens the next difficulty, if it hadn't (a kill on an easier one never takes it back).
 * Returns the newly opened difficulty, or null.
 */
export function unlockAfter(save: Save, cls: ClassName, d: Difficulty): Difficulty | null {
  const next = nextDifficulty(d);
  if (!next || unlockedDifficulties(save, cls).includes(next)) return null;
  save.unlocked[cls] = next;
  return next;
}

/**
 * Charsi's ranks as whole numbers within each upgrade's range, so a rank past a lowered maximum comes back down. A ware
 * this build doesn't sell is kept as it is (laterWares, HOR-2820): builds before this one dropped a newer build's wares
 * as they read the save and wrote it back without them, so everything bought of Charsi's new wares went the moment an
 * older build played the save, while her older wares stayed.
 */
function readRanks(raw: Record<string, unknown>): Save['ranks'] {
  const ranks: Save['ranks'] = {};
  for (const id of POWER_UP_IDS) {
    const rank = raw[id];
    if (isNumber(rank) && rank >= 1) ranks[id] = Math.min(Math.floor(rank), POWER_UPS[id].maxRank);
  }
  for (const [id, rank] of laterWares(raw)) (ranks as Record<string, number>)[id] = rank;
  return ranks;
}

/** A ware's id as a save names it (meta.ts POWER_UPS's keys). */
const WARE_ID = /^[a-z][A-Za-z0-9]{0,39}$/;

/**
 * The counts in `raw` (ranks, or ranks past the maximum) of wares this build doesn't sell, as a newer build wrote them:
 * each a whole number from 1 to MAX_EXTRA_RANKS, kept as it is for that build (HOR-2820) and never used here.
 */
function laterWares(raw: Record<string, unknown>): [string, number][] {
  return Object.entries(raw).filter(
    ([id, n]) => !Object.hasOwn(POWER_UPS, id) && WARE_ID.test(id) && !(id in Object.prototype) && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_EXTRA_RANKS,
  ) as [string, number][];
}

/**
 * Ranks past the maximum and the Imbues' count (HOR-380) from a save, onto `save` (whose ranks are in): each extra rank
 * count a whole number from 1 to MAX_EXTRA_RANKS for a ware that has them and is at its maximum, the count a whole
 * number up to MAX_IMBUES; a newer build's ware's, kept as readRanks keeps its ranks. Anything else, from a stored save
 * or a code, is dropped, as readRanks drops a rank that makes no sense.
 */
function readEndless(save: Save, rawRanks: unknown, rawImbues: unknown) {
  if (isRecord(rawRanks)) {
    const extra: NonNullable<Save['extraRanks']> = {};
    for (const id of ENDLESS_IDS) {
      const n = rawRanks[id];
      if (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_EXTRA_RANKS && save.ranks[id] === POWER_UPS[id].maxRank) extra[id] = n as number;
    }
    for (const [id, n] of laterWares(rawRanks)) if (Object.hasOwn(save.ranks, id)) (extra as Record<string, number>)[id] = n;
    if (Object.keys(extra).length > 0) save.extraRanks = extra;
  }
  if (Number.isInteger(rawImbues) && (rawImbues as number) >= 1 && (rawImbues as number) <= MAX_IMBUES) save.imbues = rawImbues as number;
}

/** Her bases to imbue from a stored save: by known class, a white base readItem accepts that she could have shown it. */
function readImbueBases(save: Save, raw: unknown) {
  if (!isRecord(raw)) return;
  for (const cls of CLASSES) {
    const item = readItem(raw[cls]);
    if (item && item.rarity === 'normal' && item.type !== 'ring' && item.type !== 'amulet') {
      delete item.at;
      setImbueBase(save, cls, item);
    }
  }
}

/** Version 1's shared set goes on `lastClass`; a piece it can't use goes to a class that can, else into the shared stash. */
function migrateShared(save: Save, shared: Equipped, lastClass: ClassName) {
  for (const slot of SLOTS) {
    const item = shared[slot];
    if (!item) continue;
    const owner = [lastClass, ...CLASSES].find((cls) => canEquip(item, cls) && !save.equippedByClass[cls]?.[slot]);
    if (owner) (save.equippedByClass[owner] ??= {})[slot] = item;
    // Nobody can wear it: into the shared stash, even past its room (it shows once there's space), rather than lose it.
    else stashShared(save, item);
  }
}

/**
 * Version 3's shared bag into the shared stash, which has room for it (a 10×4 bag's worth fits a 10×10 tab). Whatever
 * doesn't fit goes into `lastClass`'s own inventory, and past that into the first shared tab anyway, where it shows
 * once there's room, rather than be lost.
 */
function stashAll(save: Save, items: Item[], lastClass: ClassName) {
  for (const item of items) {
    delete item.at;
    const bag = (save.inventoryByClass[lastClass] ??= []);
    const shared = SHARED_TABS.some((tab) => roomFor(stashTab(save, lastClass, tab), item, STASH));
    const carried = !shared && roomFor(bag, item, INVENTORY);
    if (carried) put(bag, item, carried);
    else stashShared(save, item);
  }
  if (save.inventoryByClass[lastClass]?.length === 0) delete save.inventoryByClass[lastClass];
}

/**
 * `item` into the first shared tab with room for it, else waiting in the first (itemGrid.ts settle), shown once there's
 * room, rather than be lost.
 */
function stashShared(save: Save, item: Item) {
  for (const tab of SHARED_TABS) {
    const items = (save.stashTabs[tab] ??= []);
    const cell = roomFor(items, item, STASH);
    if (cell) return put(items, item, cell);
  }
  delete item.at;
  (save.stashTabs.shared1 ??= []).push(item);
}

/**
 * Version 5's stash, D2 1.14's 6×8 that every hero shared (HOR-145), into the first shared tab (HOR-405): each item on
 * the cell it had, as the 6×8 laid it out (a cell off it, or one another item had, took the first free one there).
 * The 6×8 lies inside the 10×10, so nothing moves; what had no room in it, or meets an item already on the tab, goes
 * where there's room (stashShared).
 */
function oldStashInto(save: Save, items: Item[]) {
  const { placements } = settle(items, LEGACY_STASH);
  const placed = new Set(placements.map((p) => p.item));
  const first = (save.stashTabs.shared1 ??= []);
  for (const item of items) {
    const own = placed.has(item) && item.at ? dropAt(first, item, item.at, STASH) : null;
    if (own?.fits && !own.swap) first.push(item);
    else stashShared(save, item);
  }
}

/**
 * The stash's tabs from a save (HOR-405): only the tab ids this version knows (STASH_TAB_IDS), each a list of at most
 * MAX_TAB_ITEMS items, each item a clean copy readItem accepts. An imported save (`strict`) is refused over anything
 * else: a tab id it doesn't know (`__proto__` among them), a tab that isn't a list or lists too many, an item readItem
 * refuses, or a non-jewel on the Gems tab (2027-01-02: jewels alone lie there). A stored save keeps what of it makes
 * sense: a non-jewel on the Gems tab moves to the shared stash, never lost. A tab whose items don't lay out (one over
 * another, or one with no room left) is settled, imported or not (HOR-902), and settle moves an item off its grid or over
 * another to the first free cell. `changed`: what was read isn't what was stored.
 */
function readStashTabs(save: Save, raw: unknown, strict: boolean): { error: string | null; changed: boolean } {
  if (raw === undefined) return { error: null, changed: false };
  const refused = { error: strict ? NOT_A_SAVE : null, changed: true };
  if (!isRecord(raw)) return refused;
  const unknown = Object.keys(raw).some((key) => !STASH_TAB_IDS.includes(key as StashTabId));
  if (strict && unknown) return refused;
  const tabs: StashTabs = {};
  const strays: Item[] = [];
  let changed = unknown;
  for (const id of STASH_TAB_IDS) {
    if (!Object.hasOwn(raw, id)) continue;
    const list = raw[id];
    if (!Array.isArray(list) || list.length > MAX_TAB_ITEMS) {
      if (strict) return refused;
      changed = true;
      if (!Array.isArray(list)) continue;
    }
    const items: Item[] = [];
    for (const value of list.slice(0, MAX_TAB_ITEMS)) {
      const item = readItem(value);
      // A cell the save gives that readItem dropped is off any grid.
      const offGrid = !!item && !item.at && isRecord(value) && value.at !== undefined;
      if (strict && (!item || offGrid)) return { error: item ? NOT_A_SAVE : UNKNOWN_GEAR, changed: true };
      if (item) items.push(item);
    }
    // The Gems tab takes jewels alone: an imported save is refused over anything else, a stored one moves the stray
    // to the shared stash below, never lost.
    if (id === GEMS_TAB) {
      const kept = items.filter((item) => stashTabAccepts(GEMS_TAB, item));
      if (kept.length !== items.length) {
        if (strict) return refused;
        for (const item of items) if (!stashTabAccepts(GEMS_TAB, item)) strays.push(item);
        items.length = 0;
        items.push(...kept);
        changed = true;
      }
    }
    // A tab that doesn't lay out (items over one another, or one with no free cell left on a crowded tab) is settled as a
    // stored save's is, not refused (HOR-902): a player's code was refused whole over The Oculus, kept loose on a tab
    // whose 20 items left no free 1x3 column. Each item stays: one with no room waits loose, as the game keeps it.
    settle(items, STASH);
    if (JSON.stringify(items) !== JSON.stringify(list)) changed = true;
    if (items.length > 0) tabs[id] = items;
  }
  save.stashTabs = tabs;
  for (const item of strays) {
    delete item.at;
    stashShared(save, item);
  }
  return { error: null, changed };
}

/**
 * The stash's Uniques tab from a save (HOR-846): a list of D2's uniques, one of each, a runeword one on each kind of
 * base (HOR-6356), each a clean copy readItem accepts under the name it has now (upgradeItem), off any grid. An old
 * save's runewords read as they are, each on its own kind. An imported save (`strict`) is refused over anything
 * else: no list, too long a one, an item readItem refuses, one that isn't a unique of the tab's or a second of one. A
 * stored save keeps what makes sense, and what it holds besides (a unique a later version dropped, a second copy) goes
 * to the shared tabs rather than be lost. `changed`: what was read isn't what was stored.
 */
function readUniques(save: Save, raw: unknown, strict: boolean): { error: string | null; changed: boolean } {
  delete save.uniques;
  if (raw === undefined) return { error: null, changed: false };
  if (!Array.isArray(raw) || raw.length > MOST_KEPT) {
    if (strict || !Array.isArray(raw)) return { error: strict ? NOT_A_SAVE : null, changed: true };
  }
  let changed = false;
  for (const value of raw.slice(0, strict ? undefined : MAX_UNIQUES_READ)) {
    const item = readItem(value);
    if (strict && !item) return { error: UNKNOWN_GEAR, changed: true };
    if (!item) {
      changed = true;
      continue;
    }
    if (upgradeItem(item) || item.at) changed = true;
    delete item.at;
    if (placeFree(save, item)) keepUnique(save, item);
    else if (strict) return { error: NOT_A_SAVE, changed: true };
    else {
      stashShared(save, item);
      changed = true;
    }
  }
  if (JSON.stringify(save.uniques ?? []) !== JSON.stringify(raw)) changed = true;
  return { error: null, changed };
}

/**
 * A saved hand's item, its hero and where it came from. A hero or an origin that makes no sense is `fallback`'s
 * inventory (with no fallback, null), so the item isn't lost; null for anything that's no item.
 */
function readHeld(raw: unknown, fallback: ClassName | null): Held | null {
  if (!isRecord(raw) || !isItem(raw.item)) return null;
  const cls = CLASSES.includes(raw.cls as ClassName) ? (raw.cls as ClassName) : fallback;
  if (!cls) return null;
  const { grid: named, x, y, slot, owner, uniques, essences } = isRecord(raw.from) ? raw.from : {};
  // Before HOR-405 the stash was one grid, the first shared tab now.
  const grid = named === 'stash' ? 'shared1' : named;
  const from: Origin =
    (grid === 'inventory' || isStashTab(grid)) && isNumber(x) && isNumber(y)
      ? { grid, x, y }
      : SLOTS.includes(slot as EquipSlot)
        ? // A slot without an owner, or with one that makes no sense, is the hero's (HOR-1690).
          slotOrigin(slot as EquipSlot, isGearOwner(owner) ? owner : HERO)
        : // Off the Uniques tab (HOR-846).
          uniques === true
          ? { uniques: true }
          : // Off the essences' count (HOR-8315).
            essences === true
            ? { essences: true }
            : { grid: 'inventory', x: 0, y: 0 };
  return { item: raw.item, cls, from };
}

/**
 * A paper doll's owner's worn set and doll (HOR-1690), for `cls`'s hand to put an item back on: null where `owner`
 * wears nothing now (a merc no longer hired), and the item goes back to the grids instead.
 */
export type DollGear = (cls: ClassName, owner: GearOwner) => { worn: Equipped; doll: PaperDoll } | null;

/** The hero's own gear, the one doll a save knows by itself. */
export function heroGear(save: Save): DollGear {
  return (cls, owner) => (owner === HERO ? { worn: (save.equippedByClass[cls] ??= {}), doll: heroDoll(cls) } : null);
}

/**
 * The item in the hand back where it was picked up from (HOR-181), as closing the screen with it in hand does: onto
 * its slot if that's still free, or its own cells, else the first free cell of its grid, its hero's inventory, then
 * the stash. Never lost: with no room anywhere it waits in its grid, shown once there's room. True if it went back on
 * a paper doll (its owner's gear changed); `gearOf` finds the doll, the hero's alone by default.
 */
export function putBack(save: Save, gearOf: DollGear = heroGear(save)): boolean {
  return putBackTo(save, gearOf).worn;
}

/**
 * Where putBack put an item: `worn` back on a paper doll, and `aside` when it went somewhere the player didn't take it
 * from, to be said (HOR-5694: an Azurewrath put back into a stash tab unsaid was read as deleted): another grid than
 * its own, or null, no grid with room. Absent when it went back on its slot, its own cells or its own grid.
 */
export interface PutBack {
  worn: boolean;
  aside?: GridName | null;
}

/** putBack, saying where the item went. */
export function putBackTo(save: Save, gearOf: DollGear = heroGear(save)): PutBack {
  const held = save.cursor;
  if (!held) return { worn: false };
  delete save.cursor;
  const { item, cls, from } = held;
  // An essence never lies on a grid (HOR-8315): it goes into the count, whatever it was picked up from.
  if (intoCount(save, item)) return { worn: false };
  const bag = (save.inventoryByClass[cls] ??= []);
  if ('slot' in from) {
    const gear = gearOf(cls, ownerOf(from));
    const doll = gear?.doll;
    if (
      gear &&
      doll &&
      doll.slots.some((s) => s.slot === from.slot) &&
      !gear.worn[from.slot] &&
      doll.fits(item, from.slot) &&
      doll.canWear(item) &&
      doll.displaced(item, gear.worn, from.slot).length === 0
    ) {
      gear.worn[from.slot] = item;
      return { worn: true };
    }
  }
  // Its place on the Uniques tab (HOR-846), if it's still free.
  if ('uniques' in from && placeFree(save, item)) {
    keepUnique(save, item);
    return { worn: false };
  }
  // Its own cells first, if nothing has been put down over them since.
  if ('grid' in from && gridAccepts(from.grid, item)) {
    const items = gridItems(save, cls, from.grid);
    const own = dropAt(items, item, from, gridSize(from.grid));
    if (own.fits && !own.swap) {
      put(items, item, from);
      return { worn: false };
    }
  }
  // Else its own grid's first free cell, then the inventory's, then the stash's tabs' (HOR-405); a non-jewel never
  // lands on the Gems tab.
  const home: GridName = 'grid' in from ? from.grid : 'inventory';
  // Its own grid isn't aside; any grid is for one off a slot or the Uniques tab.
  const went = (grid: GridName): PutBack => ('grid' in from && grid === from.grid ? { worn: false } : { worn: false, aside: grid });
  for (const grid of new Set<GridName>([home, 'inventory', ...STASH_TABS])) {
    if (!gridAccepts(grid, item)) continue;
    const items = gridItems(save, cls, grid);
    const cell = roomFor(items, item, gridSize(grid));
    if (cell) {
      put(items, item, cell);
      return went(grid);
    }
  }
  const fallback: GridName = home === 'inventory' || gridAccepts(home, item) ? home : 'personal';
  delete item.at;
  (fallback === 'inventory' ? bag : gridItems(save, cls, fallback)).push(item);
  return { worn: false, aside: null };
}

/**
 * The line that says where putBack put an item aside (HOR-5694), `name` as the player reads it: the hero's personal tab,
 * or a shared one by the number its button shows (HOR-7065, character.ts STASH_TAB_LABELS).
 */
export function putBackLine(name: string, aside: GridName | null): string {
  if (aside === null) return `No room anywhere for ${name}: it shows up once there's room`;
  if (aside === 'inventory') return `${name} went to your inventory`;
  if (aside === 'charms') return `${name} went to the Charms window`;
  if (aside === 'personal') return `${name} went to your personal stash tab`;
  if (aside === GEMS_TAB) return `${name} went to the Gems tab`;
  return `${name} went to the stash, shared tab ${SHARED_TABS.indexOf(aside) + 1}`;
}

function readEquipped(set: Record<string, unknown>): Equipped {
  const equipped: Equipped = {};
  for (const slot of SLOTS) {
    const item = set[slot];
    if (isItem(item)) equipped[slot] = item;
  }
  return equipped;
}

/**
 * The jewels in a stored worn set outside its slots (HOR-6142): 20261103.1's right-click wore a jewel in a `jewel` slot
 * no doll draws, where its stats counted and readEquipped dropped it on the next load.
 */
function wornJewels(set: Record<string, unknown>): Item[] {
  return Object.entries(set).flatMap(([slot, item]) => {
    if ((SLOTS as string[]).includes(slot) || !isItem(item) || !isJewel(item)) return [];
    delete item.at;
    return [item];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Old codes' best levels (HOR-175 to HOR-260): each a whole character level, by class. */
function isLevels(value: unknown) {
  return isRecord(value) && Object.values(value).every((level) => Number.isInteger(level) && (level as number) >= 1 && (level as number) <= MAX_LEVEL);
}

function isItem(value: unknown): value is Item {
  return isRecord(value) && typeof value.base === 'string' && typeof value.type === 'string' && Array.isArray(value.mods);
}

/**
 * The save into localStorage, and on its way to disk. Chromium keeps localStorage in memory and writes it to disk
 * later, rate-limited: a few hundred KB written as often as a run writes it gets to disk a minute or more behind. A
 * browser and a clean quit of the desktop app write what's left, but an app ended otherwise (an update's installer
 * closing it, a crash, Windows shutting down) came back with that older save: a saved run an act behind the one it was
 * in, with the gear picked up before it (HOR-529). So the desktop app is asked to write it to disk too (main.ts
 * persist): within a few seconds, or at once with `urgent`, for what a player would miss most (an act's start, Save and
 * Exit, a run's end), and the save goes with it, for the app's copy outside Chromium (HOR-2418, desktop/saveCopy.ts).
 * The website has no such call: its browser takes care of it, and a save with progress is also copied into IndexedDB
 * (HOR-2928, webCopy.ts).
 */
export function writeSave(save: Save, urgent = false): boolean {
  // An online page's save goes to its store, the game's copy: the server keeps it, from the actions (HOR-7088).
  if (saveStore) {
    saveStore.write(save);
    return true;
  }
  // A save with the Warlock read by a game without the Warlock (HOR-4429, loadSave): never written on this page.
  if (warlockHeld()) return false;
  // Only the page's own mode's save goes under its key (HOR-3532): one that says the other is never written there.
  if ((save.mode === 'hc') !== hardcore()) {
    diagnostics.note('error', `save: a ${save.mode === 'hc' ? 'Hardcore' : 'Softcore'} save was not written over ${saveMode()}'s`);
    return false;
  }
  // Hardcore's (HOR-3539, graves.ts): each living hero has her id, her grave's key, and the write its generation, past
  // every one this page has written.
  const hc = hardcore();
  if (hc) {
    heroIds(save);
    save.gen = nextGen(save.gen);
  }
  // Sealed (HOR-2866): a save changed outside the game is told by its seal as it loads.
  const text = sealedJson(save);
  const store = () => {
    try {
      localStorage.setItem(saveKey(), text);
      return null;
    } catch (error) {
      return error ?? new Error('refused');
    }
  };
  let refused = store();
  // Refused: what shares the save's room gives way, a step at a time, until it fits (HOR-1254: REPORT's queue). A step
  // is asked again while it frees room: the leaderboard's saved checkpoints give way a run at a time (HOR-5971).
  for (const step of roomForSave()) {
    while (refused && attempt('save: making room', step)) refused = store();
    if (!refused) break;
  }
  if (refused) {
    // Full, or turned off (a private window, site data blocked): progress won't survive the page. It goes on in memory,
    // and the player is told (HOR-591, saveTrouble.ts): Save and Exit's popup, the HUD as an act's start isn't saved.
    noteWrite(false, refused);
    return false;
  }
  noteWrite(true);
  // The save first, then its generation beside it: one that failed to write is never read as an old one (HOR-3539).
  if (hc) attempt('hardcore: the generation', () => savedGen(save.gen!));
  try {
    // The app's copy outside Chromium is Softcore's alone (HOR-3532): Hardcore's goes to disk with localStorage.
    (globalThis as { d2app?: { persist?(urgent: boolean, text?: string): void } }).d2app?.persist?.(urgent, hc ? undefined : text);
  } catch {
    // An app without the call (an older preload) leaves it to Chromium, as before.
  }
  // On the website, a backup copy in IndexedDB, should localStorage come back empty (HOR-2928, webCopy.ts).
  keepCopy(text, hasProgress(save), urgent);
  return true;
}

// A save code carries the save to another browser: its JSON, zlib-compressed (whose checksum catches a code copied
// short or mistyped), in URL-safe base64 behind a prefix naming the code's format. Codes are read and checked in the
// browser and never sent anywhere; anyone could have written one, so readSaveCode trusts nothing in it.
const CODE_PREFIX = 'D2S';
const CODE_FORMAT = 1;
// These stop a pasted wall of text or a zip bomb from hanging the tab, well above the biggest save a player can have
// (HOR-8877). The save lives in localStorage, which keeps at most 10 MiB a site, about 5.2 million characters: no save
// passes 5.3 MB of JSON, nor MAX_SAVE_BYTES were every character three bytes of UTF-8. A code's most is what a save of
// MAX_SAVE_BYTES makes compressed not at all (deflate's stored blocks, base64's four characters for three bytes), so
// every save within it has a code import takes: the save page's raw export of a 6 MB save near that ceiling passed the
// old 1,000,000 characters (real saves make about 0.16 characters a byte). A collector's full Uniques tab, every stash
// tab and inventory full of rare rings, is about 110,000 characters and 700 KB (HOR-2987, tests/saveCodeSize.test.ts).
export const MAX_SAVE_BYTES = 16_000_000;
export const MAX_CODE_LENGTH = 22_000_000;
// One item per cell at most, plus a set's worth that a version 1 upgrade may put past the room: a hero's inventory, and
// version 5's 6×8 stash (or a version 3 code's shared inventory, which became it), the first shared tab now.
const MAX_INVENTORY = INVENTORY_COLS * INVENTORY_ROWS + SLOTS.length;
const MAX_OLD_STASH = LEGACY_STASH.columns * LEGACY_STASH.rows + SLOTS.length;
/** The most of a stored save's Uniques tab read (HOR-846): every unique's place, and as many again to go to the shared tabs. */
const MAX_UNIQUES_READ = 2 * MOST_KEPT;
const NOT_A_CODE = "That isn't a D2 Survivors save code.";
const DAMAGED = 'That code is damaged. Copy all of it again and paste it here.';
const WARLOCK_CODE = "That save has Diablo II: Resurrected's Warlock or items, and these game files are from Diablo II without them. Extract your game files from Diablo II: Resurrected to bring it in.";
const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
const NEWER = 'That code comes from a newer version of D2 Survivors. Reload this page to update, then try again.';
const NEWER_APP = 'That code comes from a newer version of D2 Survivors. Update the app, then try again.';
const UNKNOWN_GEAR = "That code holds gear this version of D2 Survivors doesn't know. Reload this page to update, then try again.";
const UNKNOWN_GEAR_APP = "That code holds gear this version of D2 Survivors doesn't know. Update the app, then try again.";

/** Running inside the desktop app, which updates through its own feed: a page reload updates nothing there. */
const inApp = () => globalThis.location?.protocol === 'app:';

/**
 * A build label's number ("20261026.4" of "20261026.4 ·d65ccd41") as one to compare, and as said; null for a build
 * that isn't a release's ("dev ·…": a dev server or the tests).
 */
function buildNumber(label: unknown): { order: number; said: string } | null {
  const match = typeof label === 'string' ? /^(\d{8})\.(\d{1,3})(?!\d)/.exec(label) : null;
  return match ? { order: Number(match[1]) * 1000 + Number(match[2]), said: `${match[1]}.${match[2]}` } : null;
}

/**
 * The newer build a code came from (HOR-3572), as said, where it says (saveCode, `build`) and both builds are
 * releases: the desktop app updates through its own feed and can stand a build or two behind the website, and every
 * build since 20261025.1 writes save version 13, so the version alone can't tell an older build its code is newer.
 */
function newerBuild(raw: Record<string, unknown>, here: string): string | null {
  const from = buildNumber(raw.build);
  const own = buildNumber(here);
  return from && own && from.order > own.order ? from.said : null;
}

/** Why a newer build's code isn't read here: it names both builds, and how to update where the player is. */
function newerCode(from: string, here: string) {
  const own = buildNumber(here)!.said;
  return inApp()
    ? `That code comes from build ${from}, newer than this one (${own}). Update the app, then try again.`
    : `That code comes from build ${from}, newer than this one (${own}). Reload this page to update, then try again.`;
}

/**
 * Whether reading a code left a hero's bank or saved run, or a retired copy, behind (readHeroes and readRetired leave
 * what this build can't read behind on an import, HOR-871): a newer build's code is refused over it instead, so no
 * hero comes in at level 1 and none is lost when the save goes back.
 */
function heroesLeftBehind(raw: Record<string, unknown>, save: Save): boolean {
  const heroes = isRecord(raw.heroes) ? raw.heroes : {};
  const retired = isRecord(raw.retired) ? raw.retired : {};
  return CLASSES.some((cls) => {
    const entry = heroes[cls];
    const read = save.heroes?.[cls];
    if (isRecord(entry) && ((entry.kept !== undefined && !read?.kept) || (entry.run !== undefined && !read?.run))) return true;
    const copies = retired[cls];
    return Array.isArray(copies) && copies.length > retiredOf(save, cls).length;
  });
}

const HARDCORE_CODE = "That code says it's a Hardcore save. Hardcore saves stay where they're played: they can't be exported or imported.";

/**
 * The version a code with a weapon set put away says (HOR-5670), past every build's before weapon swap (SAVE_VERSION
 * 14): their import leaves `weaponSets` behind as a key it doesn't know, and set II (set I, exported while swapped) with
 * it, without a word. They refuse it as a newer version's code, to update first; this build reads it (readImported). A
 * code with nothing put away says SAVE_VERSION, and they read it as ever. Since HOR-6177 every code says SAVE_VERSION,
 * 16, past it: what those builds refuse, a stash item on the new rows with the rest.
 */
const SETS_CODE_VERSION = 15;

/**
 * The version a code says whose Uniques tab keeps a runeword on more than one kind of base (HOR-6356), past every
 * build's before it (SAVE_VERSION 16): their import refuses a second of a runeword's name as no save it could use. They
 * refuse it as a newer version's code instead, to update first; this build reads it. Any other code says what it did.
 */
const BASES_CODE_VERSION = 17;

/** Whether `save`'s Uniques tab keeps a runeword on more than one kind of base (HOR-6356): its code says BASES_CODE_VERSION. */
const keepsBases = (save: Save) => Array.isArray(save.uniques) && new Set(save.uniques.map(slotKey)).size < save.uniques.length;

/**
 * `save` as a code holds it: at SETS_CODE_VERSION where a weapon set is put away (above), at BASES_CODE_VERSION where
 * its Uniques tab keeps a runeword on more than one kind of base (HOR-6356), and with the waves' restart's
 * mark (Save.wavesRestart), each ladder without its own `waves` mark (TerrorRecord.waves), which 20261025.1's import
 * refuses as a key it doesn't know (a rollback's, HOR-3067's review). The save's mark, which that import leaves behind,
 * tells this version's import its ladders are the waves'. Anything else goes as it is.
 */
function codeSave(given: Save): Save {
  if (!isRecord(given)) return given;
  // Never below SAVE_VERSION (HOR-7065: 18, past both): a build before six shared tabs refuses the code whole rather than drop three.
  const version = keepsBases(given) ? Math.max(SAVE_VERSION, BASES_CODE_VERSION) : putAwayItems(given).length ? Math.max(SAVE_VERSION, SETS_CODE_VERSION) : null;
  const save = version !== null ? { ...given, version } : given;
  if (!save.wavesRestart) return save;
  const unmark = <T,>(record: T): T => {
    if (!isRecord(record) || record.waves !== true) return record;
    const { waves: _, ...rest } = record;
    return rest as T;
  };
  const terror = isRecord(save.terror) ? (Object.fromEntries(Object.entries(save.terror).map(([cls, record]) => [cls, unmark(record)])) as Save['terror']) : save.terror;
  const copies = (list: unknown) => (Array.isArray(list) ? list.map((copy) => (isRecord(copy) && isRecord(copy.reached) ? { ...copy, reached: { ...copy.reached, terror: unmark(copy.reached.terror) } } : copy)) : list);
  const retired = isRecord(save.retired) ? (Object.fromEntries(Object.entries(save.retired).map(([cls, list]) => [cls, copies(list)])) as Save['retired']) : save.retired;
  return { ...save, terror, retired };
}

/**
 * The save as a code to copy into another browser, with the build that made it (`build`, HOR-3572): a code's reader
 * leaves out what it doesn't know, so an older build reads it as ever, and a newer one tells a code is newer by it.
 * Never a Hardcore save's (HOR-3532): that's refused.
 */
export async function saveCode(save: Save, build: string = BUILD_ID): Promise<string> {
  if (save?.mode === 'hc' || hardcore()) throw new Error('no code is made of a Hardcore save');
  // A save with D2R's Warlock on a game without the Warlock (HOR-4429): the code is of the stored save, whole, never of
  // what this game read of it, which lacks the Warlock's hero, records and items (Codex review 7). Its callers (SAVES,
  // DOWNLOAD MY SAVE) code this device's own save. A game with the Warlock reads the code whole; one without refuses it.
  const whole = storedWarlockSave();
  if (whole) save = whole as unknown as Save;
  // Held, but the stored save can't be read now (storage blocked since it loaded): no code at all, never one without
  // the Warlock's part that looks whole (Codex review 8). SAVES and DOWNLOAD MY SAVE take the refusal as any failure.
  else if (warlockHeld()) throw new Error('warlock_save_unreadable');
  const deflated = new Blob([sealedJson({ ...codeSave(save), build })]).stream().pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(deflated).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `${CODE_PREFIX}${CODE_FORMAT}:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

/**
 * A pasted save code, checked and read but not written; a code that can't be used gives the reason instead. One a
 * newer build made (HOR-3572) says so by name, refused or with what it holds that this build can't read left in it
 * whole, and read gives `newer`, the build it came from, for SAVES to say. `here`: this build.
 */
export async function readSaveCode(code: string, here: string = BUILD_ID): Promise<{ save: Save; newer?: string } | { error: string }> {
  // Mail and chat apps wrap long lines.
  const text = code.replace(/\s+/g, '');
  if (!text) return { error: 'Paste a save code first.' };
  if (text.length > MAX_CODE_LENGTH) return { error: "That's too long to be a save code." };
  const match = /^D2S(\d+):([\w+/-]+=*)$/.exec(text);
  if (!match) return { error: NOT_A_CODE };
  const format = Number(match[1]);
  if (format !== CODE_FORMAT) return { error: format > CODE_FORMAT ? (inApp() ? NEWER_APP : NEWER) : NOT_A_CODE };
  let raw: unknown;
  try {
    const bytes = Uint8Array.from(atob(match[2].replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    raw = JSON.parse(await inflate(bytes, MAX_SAVE_BYTES));
  } catch {
    return { error: DAMAGED };
  }
  // A code with D2R's Warlock, where these game files have none (HOR-4429): written here it would lose the Warlock's part.
  if (!warlockInstalled && hasWarlock(raw)) return { error: WARLOCK_CODE };
  const save = readImported(raw);
  const newer = isRecord(raw) ? newerBuild(raw, here) : null;
  if (typeof save === 'string') {
    if (newer) return { error: newerCode(newer, here) };
    return { error: inApp() ? ({ [NEWER]: NEWER_APP, [UNKNOWN_GEAR]: UNKNOWN_GEAR_APP }[save] ?? save) : save };
  }
  if (newer && heroesLeftBehind(raw as Record<string, unknown>, save)) return { error: newerCode(newer, here) };
  // A code changed outside the game, or one from before the seal holding what no play gives, comes in edited
  // (HOR-2866). A sealed one is as the game wrote it, its own mark the game's: one made legit again (legitAgain) keeps
  // its marked items in the stash without being marked again.
  const broken = isRecord(raw) && sealBroken(raw);
  const problems = broken ? ['its seal'] : isRecord(raw) && sealState(raw) === 'sealed' ? [] : saveProblems(save);
  if (!save.leaderboard?.edited && problems.length) markEdited(save, problems);
  return newer ? { save, newer } : { save };
}

/** zlib data inflated to UTF-8 text; throws past `limit` bytes, on a bad checksum, or on text that isn't UTF-8. */
async function inflate(bytes: Uint8Array<ArrayBuffer>, limit: number) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.length;
    if (size > limit) {
      void reader.cancel();
      throw new RangeError('Save too large');
    }
    chunks.push(read.value);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(await new Blob(chunks).arrayBuffer());
}

/**
 * The save in a code, or why it can't be used. It's refused unless this version could have made it (its fields of
 * the right kinds, gear readItem accepts in slots it fits on classes that can wear it), and built from those fields
 * alone with every item a clean copy: nothing else in the code reaches the game or its storage.
 */
function readImported(raw: unknown): Save | string {
  if (!isRecord(raw) || !isNumber(raw.version)) return NOT_A_SAVE;
  // A Hardcore save stays where it's played (HOR-3532): no code is made of one, and one that says it is refused.
  if (raw.mode !== undefined) return raw.mode === 'hc' ? HARDCORE_CODE : NOT_A_SAVE;
  // A code with a weapon set put away says SETS_CODE_VERSION (codeSave): held to that below, once its sets are read. One
  // keeping a runeword on more than one kind of base says BASES_CODE_VERSION (HOR-6356).
  if (raw.version > Math.max(SAVE_VERSION, SETS_CODE_VERSION, BASES_CODE_VERSION)) return NEWER;
  const { gold, ranks, equippedByClass } = raw;
  if (!isNumber(gold) || gold < 0 || !isRecord(ranks) || !isRecord(equippedByClass)) return NOT_A_SAVE;
  // Version 6 codes carry the stash's tabs (HOR-405), read below; version 4 and 5 codes one stash every hero shared, and
  // older ones one shared inventory that was that stash: the first shared tab now.
  const oldStash = raw.version >= 6 ? [] : raw.version >= 4 ? raw.stash : raw.inventory;
  if (!Array.isArray(oldStash) || oldStash.length > MAX_OLD_STASH) return NOT_A_SAVE;
  if (raw.version >= 6 && (!isRecord(raw.stashTabs) || raw.stash !== undefined)) return NOT_A_SAVE;
  const bags = raw.version >= 4 ? raw.inventoryByClass : {};
  if (!isRecord(bags)) return NOT_A_SAVE;
  const save: Save = { ...emptySave(), gold, ranks: readRanks(ranks) };
  // The inventory's hint (HOR-413) doesn't show again in the other browser.
  if (raw.inventoryHinted === true) save.inventoryHinted = true;
  // Nor the camp's (HOR-1290).
  if (raw.waypointFound === true) save.waypointFound = true;
  // Nor the Dark Wanderer's (HOR-3538).
  if (raw.wandererNamed === true) save.wandererNamed = true;
  // Nor the developer's note (HOR-514).
  if (raw.betaNoted === true) save.betaNoted = true;
  // Nor the kept hero's (HOR-532).
  if (raw.keptNoted === true) save.keptNoted = true;
  // The LOOT FILTER comes with it (HOR-1641), or an older code's AUTO SELL as its SELL lines (HOR-1265); lines this
  // version doesn't know are off.
  const filter = readLootFilter(raw.lootFilter) ?? fromAutoSell(raw.autoSell);
  if (filter) save.lootFilter = filter;
  // The leaderboard's identity comes with it (HOR-2716); Game.transferSave notes the save as imported.
  const identity = readLeaderboardIdentity(raw.leaderboard);
  if (identity) save.leaderboard = identity;
  // Its climb records and birth too (HOR-3060), as far as they make sense: one damaged is dropped, never the code.
  const climbs = readClimbs(raw.climbs);
  if (climbs) save.climbs = climbs;
  // The chase ledger's entries (HOR-6135): a copy carries what its save hadn't had confirmed.
  const chase = readChase(raw.chase);
  if (chase) save.chase = chase;
  // A save COPY TO OFFLINE made stays an online account's (HOR-8632, online/claim.ts): the code is sealed, so a code
  // stripped of the mark comes in edited, and one keeping it claims nothing for another account.
  if (raw.fromOnline === true) save.fromOnline = true;
  const chaseSpent = readChaseSpent(raw.chaseSpent);
  if (chaseSpent) save.chaseSpent = chaseSpent;
  // The Diablo Clones waiting and the Stones of Jordan sold (HOR-406), and whether its Stones went on the ledger.
  const clones = readClones(raw.clones, CLASSES);
  if (clones) save.clones = clones;
  const sojSold = readSojSold(raw.sojSold);
  if (sojSold) save.sojSold = sojSold;
  if (raw.sojLedger === true) save.sojLedger = true;
  // Its keys and organs (HOR-6157).
  const pandemonium = readPandemonium(raw.pandemonium);
  if (pandemonium) save.pandemonium = pandemonium;
  // And the Pandemonium levels taken this cycle (HOR-6176).
  const pandemoniumDone = readPandemoniumDone(raw.pandemoniumDone);
  if (pandemoniumDone) save.pandemoniumDone = pandemoniumDone;
  // Its essences' count (HOR-8315): one with anything else in it is no code of the game's.
  const codeEssences = readEssences(raw.essences);
  if (codeEssences.strays.length) return NOT_A_SAVE;
  if (codeEssences.essences) save.essences = codeEssences.essences;
  const born = readBorn(raw.born);
  if (born) save.born = born;
  // The waves' restart's mark (HOR-3097): a code from a build with the waves has run it, and its ladders are the
  // waves' whether they carry their mark or not (saveCode leaves it out).
  const restartRead = readWavesRestart(raw.wavesRestart);
  if (restartRead) save.wavesRestart = restartRead;
  // The tier boxes' mark (HOR-8337): a code from a build with them has run them.
  const boxRead = readTierBoxes(raw.tierBoxes);
  if (boxRead) save.tierBoxes = boxRead;
  // The Shattered Light comes with it (HOR-3194), as a stored save's does.
  const light = readLight(raw.light, CLASSES);
  if (light) save.light = light;
  // And the Stolen Presents (HOR-9089).
  const christmas = readChristmas(raw.christmas);
  if (christmas) save.christmas = christmas;
  // And the day of the tree's last present (HOR-9090).
  const gift = readGiftDay(raw.christmasGift);
  if (gift !== undefined) save.christmasGift = gift;
  // And Akara's potions waiting for the next run (HOR-3298).
  const bought = readBeltBought(raw.beltBought, CLASSES);
  if (bought) save.beltBought = bought;
  // And the gear's skills the player rested (HOR-4539).
  const rested = readGearRested(raw.gearRested, CLASSES);
  if (rested) save.gearRested = rested;
  // Codes from before HOR-380 have no ranks past the maximum and no Imbues. Her bases to imbue stay behind, as her stock does.
  readEndless(save, raw.extraRanks, raw.imbues);
  // Version 3 codes carry a best time per difficulty and each class's unlocked difficulty; older ones, Normal's best.
  if (raw.version >= 3) {
    const { bestTimes, unlocked } = raw;
    if (!isRecord(bestTimes) || !isRecord(unlocked)) return NOT_A_SAVE;
    for (const d of DIFFICULTIES) {
      const time = bestTimes[d];
      if (time !== undefined && (!isNumber(time) || time < 0)) return NOT_A_SAVE;
      if (isNumber(time)) save.bestTimes[d] = time;
    }
    for (const cls of CLASSES) {
      const d = unlocked[cls];
      if (d === undefined) continue;
      if (!isDifficulty(d)) return NOT_A_SAVE;
      if (d !== 'normal') save.unlocked[cls] = d;
    }
  } else {
    const { bestTime } = raw;
    if (!isNumber(bestTime) || bestTime < 0) return NOT_A_SAVE;
    save.bestTimes.normal = bestTime;
  }
  // Codes from HOR-175 to HOR-260 carry each class's best level, which held its gear's Required Level: the run's level
  // does now (HOR-451), so it's checked for the shape those codes wrote and left out of the save.
  if (raw.bestLevels !== undefined && !isLevels(raw.bestLevels)) return NOT_A_SAVE;
  // Codes from before HOR-375 have no continued runs' best times.
  const { continuedBest } = raw;
  if (continuedBest !== undefined) {
    if (!isRecord(continuedBest) || !onlyDifficulties(continuedBest)) return NOT_A_SAVE;
    // 0 is a continued run's time that ended where it went on: written, though not kept (HOR-871).
    for (const d of DIFFICULTIES) if (continuedBest[d] !== undefined && !(isNumber(continuedBest[d]) && (continuedBest[d] as number) >= 0)) return NOT_A_SAVE;
    readContinuedBest(save, continuedBest);
  }
  // Codes from before HOR-215 have no cow level: Baal's kills are read off `unlocked`, and no one carries Wirt's Leg.
  // Codes from HOR-215 to HOR-376 name the heroes carrying it: it goes into their inventories below.
  const legs: ClassName[] = [];
  const cows = readCows(save, raw, true, legs);
  if (cows) return cows;
  // Codes from before HOR-261 have nothing sold to Charsi.
  const sold = readSold(save, raw.sold, true);
  if (sold) return sold;
  // Codes from before HOR-558 (version 7 and older) have no Terror tiers, and one saying it has is no code of the game's.
  // Read before the saved runs and heroes that go by them.
  if (raw.version < 8 && raw.terror !== undefined) return NOT_A_SAVE;
  const tiers = readTerror(raw.terror, CLASSES, true);
  if (!tiers.ok) return NOT_A_SAVE;
  if (tiers.terror) save.terror = tiers.terror;
  // The Siege's records (HOR-8155).
  const sieges = readSiege(raw.siege, CLASSES, true);
  if (!sieges.ok) return NOT_A_SAVE;
  if (sieges.siege) save.siege = sieges.siege;
  // Version 10 codes carry each class's one hero and its retired copies (HOR-2240); older ones saved runs (HOR-314) and
  // kept heroes (HOR-465), folded into one hero a class below, as a stored save's are. Neither says it has the other's.
  let v9: { runs: Runs; snapshots: Snapshots } | null = null;
  if (raw.version >= 10) {
    if (raw.runs !== undefined || raw.snapshots !== undefined) return NOT_A_SAVE;
    const heroes = readHeroes(save, raw.heroes, true);
    if (heroes) return heroes;
    const retired = readRetired(save, raw.retired, true);
    if (retired) return retired;
    readOneHeroNote(save, raw.oneHeroNote);
    // A ladder an older build restarted or swapped: what its hero has climbed since (HOR-2512).
    climbedSince(save, raw.terror);
  } else {
    if (raw.heroes !== undefined || raw.retired !== undefined) return NOT_A_SAVE;
    // Codes from before HOR-314 have no saved runs.
    const runs = readRuns(save, raw.runs, true);
    if (runs.error) return runs.error;
    // Codes from before HOR-465 (version 6 and older) have no snapshots, and one saying it has is no code of the game's.
    if (raw.version < 7 && raw.snapshots !== undefined) return NOT_A_SAVE;
    const snapshots = readSnapshots(raw.snapshots, true);
    if (snapshots.error) return snapshots.error;
    v9 = { runs: runs.runs, snapshots: snapshots.snapshots };
  }
  // Akara's free resets taken (HOR-1127), as they make sense.
  const resetsRead = readResets(raw.resets);
  if (resetsRead) save.resets = resetsRead;
  const paidRead = readPaidResets(raw.paidResets);
  if (paidRead) save.paidResets = paidRead;
  // The hirelings (HOR-1680), as a stored save's are.
  const mercsRead = readMercs(raw.mercs, CLASSES, readItem);
  if (mercsRead) save.mercs = mercsRead;
  const openRead = readHireOpen(raw.hireOpen);
  if (openRead) save.hireOpen = openRead;
  if (raw.redraftsRepaired === true) save.redraftsRepaired = true;
  if (raw.redraftEvolutionsRepaired === true) save.redraftEvolutionsRepaired = true;
  const dry = readThiefDry(raw.thiefDry);
  if (dry) save.thiefDry = dry;
  // Skill modifiers (HOR-2581), as a stored save's are: codes from before them have none.
  const modsRead = readModRecords(raw.skillMods, CLASSES);
  if (modsRead) save.skillMods = modsRead;
  if (isDryCount(raw.codexDry)) save.codexDry = raw.codexDry;
  // Codes from before HOR-1633 (version 8 and older) have no Cain, and one saying it has is no code of the game's. A
  // version 9 code's record keeps what makes sense of it, an unknown quest or mark dropped (quests.ts readCain).
  if (raw.version < 9 && raw.cain !== undefined) return NOT_A_SAVE;
  const cain = readCain(raw.cain, CLASSES);
  if (cain) save.cain = cain;
  const asked = readAsked(raw.searchAsked);
  if (asked) save.searchAsked = asked;
  // A code from before HOR-1405: its kept heroes' banishes go, as a stored save's do. One from before HOR-2066 or
  // HOR-2302: its wrongly re-drafted heroes' free resets back. Then a version 9 code's copies are one hero a class
  // (HOR-2275).
  if (v9) {
    repairKeptBanished(save, v9.snapshots);
    repairRedrafts(save, v9.snapshots);
    migrateHeroes(save, v9.runs, v9.snapshots);
  } else repairRedrafts(save, null);
  const tabs = readStashTabs(save, raw.version >= 6 ? raw.stashTabs : undefined, true);
  if (tabs.error) return tabs.error;
  // Codes from before HOR-846 have no Uniques tab.
  const kept = readUniques(save, raw.uniques, true);
  if (kept.error) return kept.error;
  const old: Item[] = [];
  for (const value of oldStash) {
    const item = readItem(value);
    if (!item) return UNKNOWN_GEAR;
    old.push(item);
  }
  if (old.length > 0) oldStashInto(save, old);
  for (const cls of CLASSES) {
    const bag = bags[cls];
    if (bag === undefined) continue;
    if (!Array.isArray(bag) || bag.length > MAX_INVENTORY) return NOT_A_SAVE;
    const items: Item[] = (save.inventoryByClass[cls] = []);
    for (const value of bag) {
      const item = readItem(value);
      if (!item) return UNKNOWN_GEAR;
      items.push(item);
    }
  }
  // Codes from before HOR-1367 (version 12 and older) have no Charms window, and one saying it has is no code of the
  // game's; nor is one with anything but charms in it, more than its 32 cells hold, or two Gheed's Fortunes.
  if (raw.charmsByClass !== undefined) {
    if (raw.version < 13 || !isRecord(raw.charmsByClass)) return NOT_A_SAVE;
    for (const cls of CLASSES) {
      const list = raw.charmsByClass[cls];
      if (list === undefined) continue;
      if (!Array.isArray(list) || list.length > CHARMS.columns * CHARMS.rows) return NOT_A_SAVE;
      const charms: Item[] = ((save.charmsByClass ??= {})[cls] = []);
      for (const value of list) {
        const item = readItem(value);
        if (!item) return UNKNOWN_GEAR;
        if (charmRefusal(save, cls, item)) return NOT_A_SAVE;
        charms.push(item);
      }
      if (!laysOut(charms, CHARMS)) return NOT_A_SAVE;
    }
  }
  giveLegs(save, legs);
  for (const cls of CLASSES) {
    const set = equippedByClass[cls];
    if (set === undefined) continue;
    if (!isRecord(set)) return NOT_A_SAVE;
    const equipped: Equipped = (save.equippedByClass[cls] = {});
    for (const slot of SLOTS) {
      if (set[slot] === undefined) continue;
      const item = readItem(set[slot]);
      if (!item) return UNKNOWN_GEAR;
      // A weapon in the shield slot only for a class that holds one in each hand (HOR-374).
      if (!fitsSlot(item, slot, cls) || !canEquip(item, cls)) return NOT_A_SAVE;
      equipped[slot] = item;
    }
    // The game never holds a shield beside a two-handed weapon, nor the Assassin's second claw beside anything else.
    if (!handsFit(equipped, cls)) return NOT_A_SAVE;
  }
  // The gear sets (HOR-8608): ids alone, read as a stored save's are.
  const gearSetsRead = readGearSets(raw.gearSets);
  if (gearSetsRead) save.gearSets = gearSetsRead;
  // Each class's weapon set put away (HOR-5670), held as its worn gear is.
  const sets = readCodeSets(raw.weaponSets, CLASSES);
  if ('bad' in sets) return sets.bad === 'gear' ? UNKNOWN_GEAR : NOT_A_SAVE;
  if (sets.sets) save.weaponSets = sets.sets;
  // A version 15 code is one with a set put away, from the builds between HOR-5670 and HOR-6177's version 16; without
  // one it's no code a build made.
  if (raw.version === SETS_CODE_VERSION && !putAwayItems(save).length) return NEWER;
  // A code made with an item in the hand (HOR-181) puts it back, as a reload does.
  if (raw.cursor !== undefined) {
    const held = readHeld(raw.cursor, null);
    const item = held && readItem(held.item);
    if (!held || !item) return UNKNOWN_GEAR;
    save.cursor = { ...held, item };
    putBack(save);
  }
  // A code's essences on its grids (one from before HOR-8315) into the count, as a stored save's are.
  moveEssencesIn(save);
  // A code's ladders from before the Terror waves (HOR-3097): their heroes climb again from tier 1, as a loaded save's do.
  // A code with the restart's mark has its ladders' own marks left out (codeSave): they're the waves', as they were.
  if (save.wavesRestart) {
    for (const cls of CLASSES) {
      const ladder = terrorOf(save, cls);
      if (ladder) ladder.waves = true;
      for (const copy of retiredOf(save, cls)) if (copy.reached.terror) copy.reached.terror.waves = true;
    }
  } else if (restartTiers(save)) tell('terror:waves', TERROR_RESTART_NOTE);
  // A code from before the tier boxes (HOR-8337): its ladders past T250 into their boxes, as a loaded save's are.
  if (raw.version < TIER_BOX_VERSION) tellTierBoxes(boxTiers(save));
  // A code from before HOR-9247: its doubled items Cleaned under the old rule go to the Hellforge again, as a loaded
  // save's do (reopenCleanedItems).
  if (raw.version < HELLFORGE_CLEAN_VERSION) {
    const worn = [...Object.values(save.equippedByClass).flatMap((set) => Object.values(set ?? {})), ...putAwayItems(save)];
    const carried = [...Object.values(save.inventoryByClass), ...Object.values(save.charmsByClass ?? {})].flatMap((bag) => bag ?? []);
    reopenCleanedItems(save, [...stashItems(save), ...carried, ...worn]);
  }
  return save;
}

/** What a save holds, to compare two before one replaces the other. */
export function saveSummary(save: Save) {
  const worn = [...Object.values(save.equippedByClass).flatMap((set) => Object.values(set ?? {})), ...putAwayItems(save)];
  const carried = [...Object.values(save.inventoryByClass), ...Object.values(save.charmsByClass ?? {})].flatMap((bag) => bag ?? []);
  return {
    gold: save.gold,
    upgrades: POWER_UP_IDS.reduce((sum, id) => sum + (save.ranks[id] ?? 0) + extraRanks(save, id), 0),
    gear: stashItems(save).length + carried.length + worn.length + (save.cursor ? 1 : 0),
    /** Normal's, as version 2 saves had only that one. */
    bestTime: save.bestTimes.normal,
  };
}

/** Charsi's ranks on the hero as a run starts, those past the maximum (HOR-380) with them. */
export function applyPowerUps(save: Save, player: Player) {
  for (const id of POWER_UP_IDS) {
    const rank = effectiveRank(save, id);
    if (rank > 0) POWER_UPS[id].apply?.(player, rank);
  }
}

/**
 * Charsi's wares for the mercenary (HOR-2544) as the save's ranks give them, those past the maximum with them:
 * account-wide, on whichever hero's merc runs (merc.ts bringMerc) and on his panel.
 */
export function mercWares(save: Save): MercWares {
  const wares: MercWares = { life: 0, resist: 0, defense: 0 };
  for (const id of POWER_UP_IDS) {
    const rank = effectiveRank(save, id);
    if (rank > 0) POWER_UPS[id].merc?.(wares, rank);
  }
  return wares;
}

/** Her wares for the mercenary. */
export const MERC_WARES = POWER_UP_IDS.filter((id) => POWER_UPS[id].merc);

/**
 * ?mercranks=N (the harness's matrix.ts --merc-ranks, HOR-2544): each of her wares for the mercenary at `n` ranks on
 * `save`, those past the maximum as ranks past it, as a player who bought them has.
 */
export function debugMercRanks(save: Save, n: number) {
  for (const id of MERC_WARES) {
    const max = POWER_UPS[id].maxRank;
    save.ranks[id] = Math.min(n, max);
    const { [id]: _, ...rest } = save.extraRanks ?? {};
    save.extraRanks = n > max ? { ...rest, [id]: Math.min(n - max, MAX_EXTRA_RANKS) } : rest;
  }
}

/** `id`'s ranks as they stand, whole and as a run applies them, to apply what a purchase adds (applyBoughtRank). */
export const rankState = (save: Save, id: PowerUpId) => ({ whole: save.ranks[id] ?? 0, effective: effectiveRank(save, id) });

/**
 * A rank of `id` bought while a run goes on (Baal's wares, between difficulties: HOR-1011), onto that run's hero and
 * allowance: what it adds over `before` (rankState), as applyPowerUps and applyRunPowerUps gave the rest as the run
 * began. Every ware's effect adds by rank, so the difference is the purchase's.
 */
export function applyBoughtRank(save: Save, id: PowerUpId, before: { whole: number; effective: number }, player: Player, run: RunAllowance) {
  const now = rankState(save, id);
  if (now.effective > before.effective) POWER_UPS[id].apply?.(player, now.effective - before.effective);
  if (now.whole > before.whole) POWER_UPS[id].applyRun?.(run, now.whole - before.whole);
}

/** Charsi's rerolls, skips and banishes on a run's level-up allowance, and her attributes' starting points: whole ranks only. */
export function applyRunPowerUps(save: Save, run: RunAllowance) {
  for (const id of POWER_UP_IDS) {
    const rank = save.ranks[id] ?? 0;
    if (rank > 0) POWER_UPS[id].applyRun?.(run, rank);
  }
}
