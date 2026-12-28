// What a Nightmare or Hell run starts with (HOR-178), for the balance harness: a hero that has finished the difficulty
// below. Dev builds only: Game.ts imports this module behind import.meta.env.DEV (?carry), so production never carries
// it.
//
// A run starts at level 1 on every difficulty (Game.reset), so what a class takes into Nightmare is what lasts between
// runs (meta.ts Save):
// - Charsi's ranks, bought with the gold its runs banked;
// - its worn gear, worn from the run's first minute and working from its D2 Required Level on (HOR-451);
// - the difficulty itself, opened by killing Baal on the one below (unlocked).
// The harness's runs otherwise play a fresh profile, which no player meets Nightmare with. carryOver gives the save a
// class that has just finished the difficulty below: a rare (or what rolls better) in every slot as the
// difficulty's last minutes drop them, and the Charsi ranks the gold of about as many runs buys (CARRY). ?carry=modest
// (HOR-271) gives it a typical player's instead (MODEST): magic gear from earlier in the run, a few slots empty, and
// the ranks of fewer runs.
import type { ClassName } from './classes/kit.ts';
import type { Difficulty } from './difficulty.ts';
import { displacedBy, isTwoHanded, priceLevel, rollItem, runItemLevel, suitsClass, type EquipSlot, type Item } from './items.ts';
import { POWER_UP_IDS, POWER_UPS, powerUpCost, type Equipped, type PowerUpId, type Save } from './meta.ts';

/**
 * Which kit the class carries: the generous end (CARRY) or a typical player's (MODEST); or, on any difficulty, the
 * returning player's (replayNormal's: a finished Normal's gear and Charsi's ranks, CARRY.nightmare), as the pacing
 * check's fresh Nightmare and Hell arms start (HOR-483, ?carry=replay); or a finished Hell's gear with a finished
 * Normal's ranks (ENDGAME, ?carry=endgame), gear asking levels a fresh run barely reaches.
 */
export type CarryKit = 'finished' | 'modest' | 'replay' | 'endgame';

/** What a class has once it has finished a difficulty: the next one's starting state. */
export interface CarryProfile {
  /** The difficulty finished, whose drops its gear is. */
  from: Difficulty;
  /** Charsi's ranks, bought. */
  ranks: Partial<Record<PowerUpId, number>>;
  /** Its worn gear: the slots filled, the minute of a run on `from` it dropped at, and its rarity. */
  gear: GearKit;
}

interface GearKit {
  slots: EquipSlot[];
  minute: number;
  /** A rare or better (what drops as rare can roll unique), or magic alone. */
  rarity: 'rare' | 'magic';
}

/** The slots a finished hero has filled, in the order they're rolled (the weapon first: a two-handed one takes the shield's). */
const SLOTS: EquipSlot[] = ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'];
/** A typical one's: no shield, gloves or second ring. */
const MODEST_SLOTS: EquipSlot[] = ['weapon', 'head', 'body', 'belt', 'boots', 'amulet', 'ring1'];
/** The minute of a run a finished hero's gear drops at: the finished difficulty's last (items.ts RUN_MINUTES). */
const LAST_MINUTE = 30;

/**
 * The wares the kits buy: all but HOR-1269's ten and HOR-2544's three for the mercenary, so the kits stay the ones their
 * baselines were measured with. The returning player's arms (tools/harness/targets.ts RETURNING_RANKS) and the career
 * gate's camp buy those too.
 */
const LATER_WARES = ['frw', 'fcr', 'sellPrice', 'potions', 'experience', 'firePierce', 'coldPierce', 'lightningPierce', 'poisonPierce', 'physicalPierce', 'mercLife', 'mercResist', 'mercDefense'];
const KIT_WARES = POWER_UP_IDS.filter((id) => !(LATER_WARES as PowerUpId[]).includes(id));

/** Every one of Charsi's ranks the kits buy: 115,000 gold's worth. */
const ALL_RANKS = Object.fromEntries(KIT_WARES.map((id) => [id, POWER_UPS[id].maxRank])) as Partial<Record<PowerUpId, number>>;

/**
 * The class that finished Normal (for Nightmare) and Nightmare (for Hell).
 *
 * Its ranks are what the finished difficulty's gold buys, each time the cheapest rank left (powerUpCost). The harness
 * measured a full Normal run banking 6,000-6,800 gold and a kiting one that falls in Act IV 3,500-4,600 (smart builds,
 * god and kite, on 4896cee: Baal's and the act bosses' piles, uniques' 50, a pile from one kill in fifty, barrels). A
 * player who has finished Normal has played some ten runs, most falling short of Baal (the harness's kiting runs kill
 * him about half the time): about 40,000 gold, which buys six ranks of each attribute and of Gold Find, five of Magic
 * Find, four of Replenish Life, three of Damage Reduced and of each level-up allowance, and a Resurrect. Nightmare's
 * piles are twice Normal's (DIFFICULTY gold) and Gold Find adds to them, so a handful of Nightmare runs buy the rest: a
 * class going into Hell has every rank.
 */
export const CARRY: Record<'nightmare' | 'hell', CarryProfile> = {
  nightmare: {
    from: 'normal',
    ranks: {
      strength: 6,
      dexterity: 6,
      vitality: 6,
      energy: 6,
      goldFind: 6,
      magicFind: 5,
      replenish: 4,
      damageReduced: 3,
      rerolls: 3,
      skips: 3,
      banishes: 3,
      resurrect: 1,
    },
    gear: { slots: SLOTS, minute: LAST_MINUTE, rarity: 'rare' },
  },
  hell: { from: 'nightmare', ranks: ALL_RANKS, gear: { slots: SLOTS, minute: LAST_MINUTE, rarity: 'rare' } },
};

/**
 * A typical player's class going into Nightmare and Hell (HOR-271), where CARRY is a careful one's. Its gear is magic,
 * found by Act IV's opening (minute 20) and kept: a weapon, helm, armour, belt, boots, an amulet and one ring, with no
 * shield, gloves or second ring. Its ranks are fewer runs' gold, cheapest first (ranksBought): into Nightmare one Normal
 * clear and two runs that fell in Act IV (15,000 gold: four ranks of each attribute and Gold Find, three of Magic Find
 * and Replenish Life, two of Damage Reduced, no Resurrect), into Hell what CARRY's Nightmare has (40,000).
 */
export const MODEST: Record<'nightmare' | 'hell', CarryProfile> = {
  nightmare: { from: 'normal', ranks: ranksBought(15_000), gear: { slots: MODEST_SLOTS, minute: 20, rarity: 'magic' } },
  hell: { from: 'nightmare', ranks: ranksBought(40_000), gear: { slots: MODEST_SLOTS, minute: 20, rarity: 'magic' } },
};

/**
 * A player who has finished Hell and starts a fresh Nightmare or Hell (HOR-483, the pacing check's endgame arm): a rare
 * or better in every slot as Hell's last minutes drop them, asking levels in the 60s to 80s (HOR-451), so it stays red
 * for most of a run that starts at level 1; and a finished Normal's ranks, the returning player's.
 */
export const ENDGAME: CarryProfile = { from: 'hell', ranks: CARRY.nightmare.ranks, gear: { slots: SLOTS, minute: LAST_MINUTE, rarity: 'rare' } };

/** Charsi's ranks `gold` buys of the kits' wares, each time the cheapest rank left (powerUpCost). */
export function ranksBought(gold: number): Partial<Record<PowerUpId, number>> {
  const ranks: Partial<Record<PowerUpId, number>> = {};
  for (;;) {
    let best: PowerUpId | null = null;
    let cost = Infinity;
    for (const id of KIT_WARES) {
      const rank = ranks[id] ?? 0;
      if (rank < POWER_UPS[id].maxRank && powerUpCost(id, rank) < cost) [best, cost] = [id, powerUpCost(id, rank)];
    }
    if (!best || cost > gold) return ranks;
    gold -= cost;
    ranks[best] = (ranks[best] ?? 0) + 1;
  }
}

/** Rolls per slot before it's left empty (a type comes up about one roll in ten). */
const TRIES = 400;

/**
 * Gear for each of `kit`'s slots, as the minute of a run on `from` it names drops it (as pickups.ts dropItem rolls it:
 * at the item level of the area a run is in then, priced by it, items.ts priceLevel): only gear that suits the class, and no shield beside a two-handed weapon. Its bases are the best of their kind
 * in reach (DropOptions.bestBases), as a hero keeps the best of many drops (HOR-330).
 */
export function carriedGear(cls: ClassName, from: Difficulty, kit: GearKit): Equipped {
  const itemLevel = runItemLevel(kit.minute, from);
  const level = priceLevel(from, itemLevel);
  const equipped: Equipped = {};
  for (const slot of kit.slots) {
    if (slot === 'shield' && equipped.weapon && isTwoHanded(equipped.weapon, cls)) continue;
    const type = slot === 'ring1' || slot === 'ring2' ? 'ring' : slot;
    let item: Item | null = null;
    for (let i = 0; i < TRIES && !item; i++) {
      const roll = rollItem(level, 0, { cls, difficulty: from, itemLevel, minRarity: kit.rarity, bestBases: true });
      if (kit.rarity === 'magic' && roll.rarity !== 'magic') continue;
      if (roll.type === type && suitsClass(roll, cls) && displacedBy(roll, equipped, cls).length === 0) item = roll;
    }
    if (item) equipped[slot] = item;
  }
  return equipped;
}

/** A rare or better in every slot, as the last minutes of a run on `from` drop them: CARRY's gear. */
export function finishedGear(cls: ClassName, from: Difficulty): Equipped {
  return carriedGear(cls, from, CARRY[from === 'normal' ? 'nightmare' : 'hell'].gear);
}

/**
 * `save` with `cls` as it starts a run on `difficulty` having finished the one below (CARRY, or MODEST for `kit`
 * 'modest', a finished Normal's kit on either for 'replay', ENDGAME's for 'endgame'): that difficulty open, Charsi's ranks bought and its gear
 * worn. Normal is a fresh class's: nothing changes.
 */
export function carryOver(save: Save, cls: ClassName, difficulty: Difficulty, kit: CarryKit = 'finished'): Save {
  if (difficulty === 'normal') return save;
  const profile = kit === 'replay' ? CARRY.nightmare : kit === 'endgame' ? ENDGAME : (kit === 'modest' ? MODEST : CARRY)[difficulty];
  save.unlocked[cls] = difficulty;
  for (const [id, rank] of Object.entries(profile.ranks) as [PowerUpId, number][]) save.ranks[id] = Math.max(save.ranks[id] ?? 0, rank);
  save.equippedByClass[cls] = carriedGear(cls, profile.from, profile.gear);
  return save;
}

/**
 * `save` with `cls` as a returning player starts Normal again (HOR-416, ?replay): what a class that has finished Normal
 * carries into Nightmare (CARRY, or MODEST for `kit` 'modest'), its ranks bought and its gear worn, but on Normal, with
 * nothing new unlocked. Real players come back to Normal with their stash and Charsi's ranks; a fresh profile is the
 * harness's other end.
 */
export function replayNormal(save: Save, cls: ClassName, kit: CarryKit = 'finished'): Save {
  const profile = (kit === 'modest' ? MODEST : CARRY).nightmare;
  for (const [id, rank] of Object.entries(profile.ranks) as [PowerUpId, number][]) save.ranks[id] = Math.max(save.ranks[id] ?? 0, rank);
  save.equippedByClass[cls] = carriedGear(cls, profile.from, profile.gear);
  return save;
}
