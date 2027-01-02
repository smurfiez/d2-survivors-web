// Every change to the save outside a run, as an action (HOR-7088, docs/design/2026-11-06-online-heroes.md section 4,
// "One code for every change"): a typed, plain-data request, and one step that checks it with the game's own rules and
// writes it. `apply(save, action)` is the pure form, a new save or the old one with why it was refused; the account
// object on the server runs it there (phase 4's second half), and offline play runs the same step on the device
// (`commit`). No feature needs a second, server-side version, and the two never drift.
//
// - **Items by id, never by object:** an action names an item by its save id (Item.id) and where it lies, so it means
//   the same on any copy of the save, the server's too.
// - **Randomness from the action's seed:** each action carries `seed`, and every draw its step makes (a gamble's roll,
//   Charsi's stock, Larzuk's sockets, a new item's id) comes from it (simRandom.ts drawingFrom), never Math.random or
//   the run's generator. Offline the device draws the seed (`newActionSeed`); online the server will.
// - **A refusal changes nothing:** every step finds what it acts on and checks every rule before it writes anything
//   (tests/saveActions.test.ts holds each refusal to it). The two that call rule code which may write before it
//   refuses (Akara's start over and swap, `GUARDED`) are committed over a snapshot that's put back if they refuse or
//   throw. A step that throws for any other reason (a bug) can still leave what it wrote by then.
// - **Offline commits in place** (`commit`): the camp's screens hold the save's items by reference (the hand, the anvil,
//   a gamble just revealed, a run's ids), so offline play runs the step on its own save, once, with no copy.
// - **One id, one item:** an id that matches two items where the step looks (an edited or imported save, an old
//   duplicate) is refused ('ambiguous') rather than guessed at; the screen logs it.
// - **What stays the screen's:** sounds, lines, the run's hero taking her new gear on (Game.afterGear), the floor's
//   loot looked at again. A step returns what it did (`Done`) for the screen to say it.
//
// The full list of the save's changes, and which are actions yet: docs/reference/save-actions.md.
import type { ClassName } from './classes/kit.ts';
import { akaraStockFor, buyPotion, potionRefusal, type AkaraPotion } from './akaraWares.ts';
import { beltRows } from './belt.ts';
import { handOver, heldBound, spentCopy, takeMalus, useQuestItem, type QuestUse } from './cainRewards.ts';
import { akaraWord, giveRings, markAsked, translate, type AkaraWord } from './cainSearch.ts';
import { sojSold } from './clone.ts';
import { hideOwed, lashOwed, letterOpen, hornsOwed, maskOwed, wearWings } from './quests.ts';
import { GIFT_ROOM, giftDay, giftDue, rollGift } from './christmasGift.ts';
import { christmasOn, utcDay } from './christmas.ts';
import { letterEssences, letterSoj, rollTreeSkiller, type Wish } from './christmasLetter.ts';
import type { SkillPage } from './classes/trees.ts';
import { KEY_CODES, pandemoniumItem, takePandemonium } from './pandemonium.ts';
import { addModPoint, setSkillMod } from './skillModSave.ts';
import { fillsSet, swapRefused, swapWeapons, type SwapFrom } from './weaponSwap.ts';
import { openRedraft, redraftStep, type OpenRedraft, type OpenRedrafts, type RedraftAfter } from './redraftSteps.ts';
import type { Difficulty } from './difficulty.ts';
import { activeMerc, hire, hireable, resurrect, takeBack, type MercType } from './hire.ts';
import { dropAt, fromStash as heldFromStash, GEMS_TAB, INVENTORY, CHARMS, lift, put, roomFor, SHARED_TABS, STASH, STASH_TABS, stashTabAccepts, stow, type Cell, type GridName, type Origin, type StashPage, type StashTab } from './itemGrid.ts';
import {
  DESTRUCTION_ESSENCE,
  gearTotals,
  HATRED_ESSENCE,
  newId,
  fillStacks,
  hasEmptySocket,
  isCharm,
  isGambleSlot,
  isEssence,
  isLarzuk,
  isStackable,
  isJewel,
  isWirtsLeg,
  larzukSockets,
  makingIds,
  replaceJewel,
  sameStack,
  setCount,
  socketJewel,
  socketRefusal,
  STACK_MOST,
  stackCount,
  makeKrampusHorns,
  makeKrampusMask,
  makeKrampusLash,
  makeKrampusHide,
  takeOne,
  type EquipSlot,
  type Item,
} from './items.ts';
import { GEAR_SETS, saveGearSet, wearGearSet, type SetWorn } from './gearSets.ts';
import { beforeRedraft, dropKept, keepBuild, restoreBuild } from './buildKept.ts';
import { applyGridSort, type SortMode } from './gridSort.ts';
import { setAway, type LootFilter } from './lootFilter.ts';
import {
  absolve,
  boughtFor,
  buyBack,
  buybackRoom,
  buyPrice,
  buyRank,
  buyRanks,
  charmRefusal,
  GOD_TIER_VERSION,
  charmsOf,
  endHeroRun,
  ensureGamble,
  ensureImbue,
  ensureStock,
  gambleLevel,
  gambleOn,
  gamblePrice,
  gridItems,
  gridSize,
  heroGear,
  imbueCost,
  imbueOn,
  keepGear,
  legitAgain,
  MAX_BULK_RANKS,
  nextMercLevel,
  pointsOver,
  putBackTo,
  redraftTarget,
  rerollGamble,
  resetHero,
  resetHeroStats,
  statsToReset,
  restartHero,
  sellHeld,
  sellTo,
  soldItems,
  spendCampPoints,
  stashTab,
  stashTabOf,
  swapRetired,
  vendorPrice,
  type DollGear,
  type Equipped,
  type Held,
  type PowerUpId,
  type Save,
} from './meta.ts';
import { withPick } from './mercView.ts';
import { forgeable, itemCapLines, itemTemperLines, takeForge } from './forge.ts';
import { countStack, dropStack, intoCount } from './essences.ts';
import { collectJewels, inventoryJewels } from './gemsTab.ts';
import { anvilItems, essencesOf, forgePrice, payOwed, spendEssences } from './forgeAnvil.ts';
import { forgeTry, type ForgeAct, type ForgeRefusal, type HellforgeOutcome } from '../leaderboard/forge.ts';
import { HERO, ownerOf, slotOrigin, type GearOwner } from './paperDoll.ts';
import { boundGrid, isBound, isCodex, questItemKind } from './questItems.ts';
import type { ChristmasRecord, QuestId } from './quests.ts';
import { drawingFrom, SimRandom, simRandom } from './simRandom.ts';
import { CRAFT_EDITION, craftedItem, craftRecipe, craftStep, type CraftRefusal, type CraftStep } from './craft.ts';
import { claimable, craftEssences, craftFinished, craftOf, craftRecord, craftUnlocked, spendCraftEssence, type CraftRecord } from './craftSave.ts';

/** A crafted item's price level (Item.level, sellPrice): Terror's top, as a deep tier's drop. */
const CRAFT_PRICE_LEVEL = 905;
import { betterTwin, collectAll, isKept, keepUnique, keptCopy, placeFree, rollsBetter, swapTwin, takeUnique, toCollect, uniqueSlot } from './uniquesTab.ts';
import type { Attribute } from './upgrades.ts';

/** The hand's item put down on a worn slot or an item in a grid: where the target lies. */
export type ItemPlace = { grid: Exclude<GridName, 'charms'>; item: string } | { slot: EquipSlot; owner: GearOwner };

/** Every action, by kind. `cls` is the hero whose screen it's done from (her inventory, her stash's personal tab). */
export type ActionBody =
  // ——— The hand, the grids, the paper dolls and the stash (Game.gearActions) ———
  | { kind: 'pickUp'; cls: ClassName; item: string; from: Origin }
  | { kind: 'putDown'; cls: ClassName; grid: GridName; cell: Cell; socket?: number }
  | { kind: 'wear'; cls: ClassName; owner: GearOwner; slot: EquipSlot; socket?: number }
  | { kind: 'equip'; cls: ClassName; owner: GearOwner; item: string; slot?: EquipSlot; stash: boolean }
  | { kind: 'unequip'; cls: ClassName; owner: GearOwner; slot: EquipSlot }
  | { kind: 'moveCharm'; cls: ClassName; item: string; stash: boolean }
  | { kind: 'toStash'; cls: ClassName; item: string; page: StashPage }
  | { kind: 'fromStash'; cls: ClassName; item: string }
  | { kind: 'moveHeld'; cls: ClassName; page: StashPage }
  | { kind: 'keepHeld'; cls: ClassName }
  | { kind: 'swapTwin'; cls: ClassName; item: string }
  | { kind: 'collectAll'; cls: ClassName }
  | { kind: 'collectGems'; cls: ClassName }
  | { kind: 'sortGrid'; cls: ClassName; grid: GridName; mode: SortMode }
  | { kind: 'liftToUse'; cls: ClassName; item: string; stash: boolean }
  | { kind: 'putBack' }
  | { kind: 'discardHeld' }
  // ——— Charsi, Gheed and Akara's trade windows ———
  | { kind: 'shopShown'; cls: ClassName; stock: boolean; imbue: boolean; gamble: boolean; akara: boolean }
  | { kind: 'buyRank'; id: PowerUpId; count?: number }
  | { kind: 'buyStock'; cls: ClassName; item: string }
  | { kind: 'buyAkara'; cls: ClassName; item: string }
  | { kind: 'buyPotion'; cls: ClassName; potion: AkaraPotion }
  | { kind: 'buyBack'; buyer: ClassName | null; item: string }
  | { kind: 'sell'; cls: ClassName; item: string }
  | { kind: 'sellHeld' }
  | { kind: 'gamble'; cls: ClassName; item: string }
  | { kind: 'rerollGamble'; cls: ClassName }
  | { kind: 'imbue'; cls: ClassName }
  // ——— Akara, Kashya, Cain and the hero's points ———
  | { kind: 'spendPoints'; cls: ClassName; attribute: Attribute; n: number }
  | { kind: 'akaraReset'; cls: ClassName }
  | { kind: 'akaraStats'; cls: ClassName }
  | { kind: 'akaraRestart'; cls: ClassName }
  | { kind: 'akaraSwap'; cls: ClassName; index: number }
  | { kind: 'cainHandOver'; cls: ClassName }
  | { kind: 'hire'; cls: ClassName; type: MercType; name: number }
  | { kind: 'takeBack'; cls: ClassName; type: MercType }
  | { kind: 'resurrectMerc'; cls: ClassName }
  | { kind: 'mercPick'; cls: ClassName; slot: number; pick: string }
  // ——— The camp's own changes (HOR-7599): Akara's word of the Search for Cain, the weapon sets swapped, a quest item
  // used, a Skill Modifier point placed, Tyrael's wings worn. In a run the swap, the points and the wings are the run's
  // (its input, its batches), and so are the quest items used there.
  | { kind: 'akaraSearch'; cls: ClassName }
  | { kind: 'swapWeapons'; cls: ClassName; from: SwapFrom; button?: true }
  | { kind: 'useQuest'; cls: ClassName; item: string; choice?: number | Attribute }
  | { kind: 'useToken'; cls: ClassName; item: string }
  | { kind: 'readCodex'; cls: ClassName; item: string }
  | { kind: 'setSkillMod'; cls: ClassName; skill: string; option: string | null }
  | { kind: 'wearWings'; cls: ClassName; on: boolean }
  // The Stolen Presents (HOR-9089): the twelve brought to the camp's tree, for Krampus's Horns.
  | { kind: 'christmasTree'; cls: ClassName }
  // A present a day at the camp's tree while the event runs (HOR-9090).
  | { kind: 'christmasGift'; cls: ClassName }
  // The letter to Diablo, once a save once all 48 presents are back (HOR-9204, christmasLetter.ts): its wish, the tree
  // picked for a skiller, the item and line picked for a sure temper.
  | { kind: 'christmasLetter'; cls: ClassName; wish: Wish; page?: SkillPage; item?: string; line?: string }
  // ——— Akara's re-draft, online (HOR-7599, option B: redraftSteps.ts): opened (her saved run's, or her bank's for a
  // waypoint start bound for `bound`), then each card taken, a reroll, a skip, a banish, or Done on a last hand of
  // evolutions, each against her re-draft held open (ActionEnv.redrafts). Offline it's Game.redraftKept's own loop. ———
  | { kind: 'redraftOpen'; cls: ClassName; onRun: boolean; bound: Difficulty | null }
  | { kind: 'redraftPick'; cls: ClassName; index: number }
  | { kind: 'redraftBanish'; cls: ClassName; index: number }
  | { kind: 'redraftReroll'; cls: ClassName }
  | { kind: 'redraftSkip'; cls: ClassName }
  | { kind: 'redraftDone'; cls: ClassName }
  // ——— The LOOT FILTER (HOR-1641) ———
  | { kind: 'lootFilter'; filter: LootFilter }
  // ——— Charsi's Forge (HOR-7092): online the account object rolls it; offline this device does (HOR-7493) ———
  | { kind: 'forge'; cls: ClassName; item: string; act: ForgeAct }
  | { kind: 'forgeRefund'; cls: ClassName }
  // ——— Tools of the Trade (HOR-8111, craft.ts, craftSave.ts): online the account object deals every card from the craft's
  // seed, which `craftOpen` draws from its own (the server's), spends the essences a reroll or a raise costs, and makes the
  // item from its own record once the run that played it is proven (ActionEnv.craftProven). The run plays each step as
  // the save took it (Game.ts craftAct), so its replay deals the same. ———
  | { kind: 'craftOpen'; cls: ClassName }
  | { kind: 'craftStep'; cls: ClassName; step: CraftStep }
  | { kind: 'craftClaim'; cls: ClassName }
  | { kind: 'craftRefused'; cls: ClassName }
  // ——— Gear sets (HOR-8608, gearSets.ts): what she wears saved as set `index`, or the set put on. Ids from the save
  // alone: the action names no item. ———
  | { kind: 'saveGearSet'; cls: ClassName; index: number }
  | { kind: 'wearGearSet'; cls: ClassName; index: number }
  // ——— Akara restores the build from before the hero's last re-draft (HOR-7957, buildKept.ts): the one the save keeps. ———
  | { kind: 'restoreBuild'; cls: ClassName };

/**
 * An action: its body, and the seed every draw it makes comes from (a uint32). Online, the server picks the seed and
 * gives `stamp`, the millisecond it applied the action: its new items' ids are then made from the two (`onlineId`), so
 * the server and the game's copy make the same items with the same ids.
 */
export type SaveAction = ActionBody & { seed: number; stamp?: number };
export type ActionKind = ActionBody['kind'];

/** Why an action was refused: the screen says it as the game always has. */
export type Refusal =
  /** Something is in the hand already. */
  | 'busy'
  /** Nothing is in the hand. */
  | 'empty'
  /** The item isn't where the action says (a stale screen, or a copy of the save that moved on). */
  | 'gone'
  /** It doesn't go down there (over two items, off the grid, a slot it doesn't fit): the hand keeps it, said nothing. */
  | 'fit'
  /** A quest item is its hero's own (HOR-1636): her inventory or personal tab only. */
  | 'bound'
  /** The doll's owner can't wear it. */
  | 'wear'
  /** No room in the inventory. */
  | 'full'
  /** No room in the inventory for what a swap takes off. */
  | 'swapRoom'
  /** No room in the stash's tab. */
  | 'tabRoom'
  /** The Uniques tab keeps uniques, set items and runewords alone. */
  | 'unique'
  /** The Uniques tab keeps one of each, and this twin doesn't roll better. */
  | 'twin'
  /** A twin that rolls better: swap it in (`swapTwin`) rather than put it there. */
  | 'better'
  /** The Charms window: not a charm, a second Gheed's Fortune, or no room. */
  | 'charm'
  | 'one'
  | 'charmRoom'
  /** Larzuk's Essence refused (items.ts socketRefusal). */
  | 'socket:quest'
  | 'socket:socketed'
  | 'socket:none'
  /** A vendor won't buy it (Wirt's Leg, Cain's quest items). */
  | 'sale'
  /** Not enough gold. */
  | 'gold'
  /** No room for what's bought. */
  | 'room'
  /** Nothing to do (Collect with nothing missing). */
  | 'nothing'
  /** Only jewels go on the Gems tab (2027-01-02). */
  | 'jewels'
  /** Not open to the save yet (a hireling's type). */
  | 'shut'
  /** The game's rule for it says no (meta.ts and the rest return false or null). */
  | 'rule'
  /** The id names two or more items where the step looks: refused rather than act on the wrong one. */
  | 'ambiguous'
  /** A guarded step's snapshot couldn't be taken (something on the save isn't plain data): refused, nothing run. */
  | 'uncopyable'
  /** Online, the action waits for the server's seed (src/game/online/sync.ts): the screen redraws once it's in. */
  | 'pending'
  /** Charsi's Forge: too few Burning Essences of Terror for the try, or the Forge's own refusal (leaderboard/forge.ts). */
  | 'essence'
  | `forge:${ForgeRefusal}`
  /**
   * Tools of the Trade (HOR-8111): a step its craft refuses (craft.ts CraftRefusal), a claim no proven run made, or a new
   * craft while the last one's item waits to be claimed (HOR-8618), or a claim whose run its replay refused.
   */
  | `craft:${CraftRefusal | 'shut' | 'none' | 'unproven' | 'claimed' | 'waiting' | 'refused'}`;

/** A doll's gear changed: whose hero's, and whose doll (the hero's own, or her hireling's). */
export interface GearChange {
  cls: ClassName;
  owner: GearOwner;
}

/** What an action did, for the screen to say: each field where the action has it. */
export interface Done {
  /** The item it moved, bought, made or sold: the one on the save it returned. */
  item?: Item;
  /** Gold paid or received. */
  price?: number;
  /** The dolls whose worn gear changed (the Charms window counts as the hero's): the run's hero takes it on. */
  gear?: GearChange[];
  /** The hand's item went into the item under it (a jewel, Larzuk's Essence, a stack), not down on the grid. */
  into?: true;
  /** The sockets Larzuk's Essence gave, for the line. */
  sockets?: number;
  /** putBack: back on a paper doll, or put somewhere the player didn't take it from (`null`: nowhere had room). */
  worn?: boolean;
  aside?: GridName | null;
  /** How many: Collect's items, points placed, the essences a refund paid (forgeRefund, HOR-7782). */
  count?: number;
  /** Bulk rank purchase (buyRank with count): the ranks bought and the gold they cost together. */
  bought?: number;
  spent?: number;
  /** The Uniques tab's swap: the old copy came up into the hand, or lies where the new one was. */
  swapped?: 'hand' | 'place';
  /** Akara's reset: free or paid. */
  reset?: 'free' | 'paid';
  /** Cain's hand-over: what he gave, and the rewards still waiting for room. */
  given?: Item[];
  waiting?: QuestId[];
  /** A hireling replaced at Kashya's: where his gear went. */
  kept?: 'inventory' | 'stash' | 'both';
  /** Passed, but the save is as it was (a window with nothing to roll, Cain with nothing to give): nothing to write. */
  same?: true;
  /** Akara's word of the Search for Cain (HOR-7599, cainSearch.ts akaraWord): the one she said. */
  search?: AkaraWord;
  /** A quest item used, or why not (cainRewards.ts useQuestItem, meta.ts absolve): the screen says it. */
  use?: QuestUse;
  /** A Stone of Jordan sold (clone.ts sojSold): D2's lines to say. */
  soj?: string[];
  /**
   * A re-draft's step (HOR-7599): the re-draft open after it (its hand to show), or null once it's done; `count` the
   * Skill Modifier points its end freed. Absent from every other action's answer.
   */
  redraft?: OpenRedraft | null;
  /** Akara's restore (HOR-7957): whether the hero's saved run took the build too. `count` the options it freed. */
  restored?: { run: boolean };
  /** A gear set saved or cleared, or put on and what it did (HOR-8608, gearSets.ts SetWorn). */
  gearSet?: { saved: 'saved' | 'cleared' } | SetWorn;
  /** A Forge try: what it did (a temper took its `line` or missed, a clean, an upgrade, the Hellforge's fate). */
  forge?: { outcome: 'took' | 'undone' | 'missed' | 'cleaned' | 'upgraded' | HellforgeOutcome; line?: string };
}

/**
 * What `apply` and `commit` answer. `drew`: the step drew a number from its seed or made an item (whose id draws), so
 * another seed would have done otherwise; online, such an action waits for the server's seed (src/game/online/sync.ts).
 */
export type ActionResult = { ok: true; save: Save; done: Done; drew: boolean } | { ok: false; save: Save; error: Refusal };

/**
 * What a step needs beyond the save: each doll's rules (paperDoll.ts), the hero's from the save alone and a hireling's
 * from the hirelings' tables (Game.mercDoll) where the caller has them. `gear(save)` answers for that save, so `apply`'s
 * copy and the live save each find their own worn sets.
 */
export interface ActionEnv {
  gear?: (save: Save) => DollGear;
  /**
   * The re-drafts open (HOR-7599, online), a hero's at most each: the account object's, or the game's copy's; none
   * offline. While a hero's is, her other actions are refused (`busy`): those naming her class, and the hand's own on
   * an item she holds (`cursor.cls`). Every other hero's camp goes on as ever.
   */
  redrafts?: OpenRedrafts;
  /**
   * Tools of the Trade (HOR-8111): whether a run proven by its replay played `cls`'s craft `record` to its end, The Smith
   * slain (the account object's, from its replays' verdicts). Offline none: the device played it.
   */
  craftProven?: (cls: ClassName, record: CraftRecord) => boolean;
  /**
   * Whether the run that won `cls`'s craft `record` was refused by its replay, and no run since it that won is proven or
   * still being checked (HOR-8618's follow-up: the account object's, from its runs). Offline none.
   */
  craftRefused?: (cls: ClassName, record: CraftRecord) => boolean;
  /**
   * The call's build is older than the server's MIN_BUILD, let through for its own open run's moves alone (account.ts
   * `oldBuild`: a live release raises MIN_BUILD to its build). Such a build's page still offers a
   * Stone of Jordan spent on the Diablo Clone, and its replay, on that build, buys it back: so its buyBack takes it, and
   * an honest run open across the release isn't parted from its replay (HOR-9205). Offline and the camp, never.
   */
  oldBuild?: boolean;
}

/** A step's own answer: what it did, or why it was refused. */
type Step = { ok: true; done: Done } | { ok: false; error: Refusal };
const done = (d: Done = {}): Step => ({ ok: true, done: d });
const no = (error: Refusal): Step => ({ ok: false, error });

/** The most new items one online action makes: each id's place in it is two base-36 characters. */
export const ONLINE_IDS_MOST = 36 * 36;

/**
 * The `n`th new item's id in an online action with `seed` and `stamp` (HOR-7088): the seed in 6 base-36 characters (7
 * from 36^6 on: a 17-character id, which the online board reads as the server's, legit.ts ONLINE_ITEM_ID_SHAPE, HOR-7090),
 * `n` in 2, and the stamp's millisecond in the last 8, where every id keeps the millisecond it was made (items.ts newId).
 * The server never gives one save the same seed twice (online/src/seeds.ts), so no two items of a save share an id.
 */
export function onlineId(seed: number, stamp: number, n: number): string {
  if (!(n >= 0 && n < ONLINE_IDS_MOST)) throw new Error(`an online action made more than ${ONLINE_IDS_MOST} items`);
  const pad = (value: number, width: number) => value.toString(36).padStart(width, '0');
  return pad(seed >>> 0, 6) + pad(n, 2) + pad(Math.max(0, Math.floor(stamp)), 8);
}

/** A fresh seed for an action played on this device. */
export function newActionSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/**
 * The pure form: `action` on a copy of `save`, and the copy once it passed; refused, `save` itself and why. `save`
 * is never changed. What the server's account object will run.
 */
export function apply(save: Save, action: SaveAction, env: ActionEnv = {}): ActionResult {
  const copy = structuredClone(save);
  const step = run(copy, action, env);
  return step.ok ? { ok: true, save: copy, done: step.done, drew } : { ok: false, save, error: step.error };
}

/**
 * The steps that call rule code which may write before it refuses: Akara's start over and swap end the hero's saved
 * run (meta.ts endHeroRun) before meta.ts restartHero or swapRetired has its say; a gear set put on (HOR-8608) moves
 * items before it knows what came off has room. `commit` runs them over a snapshot.
 */
export const GUARDED: ReadonlySet<ActionKind> = new Set<ActionKind>(['akaraRestart', 'akaraSwap', 'wearGearSet']);

/**
 * Offline play's form: `action` run once on `save` itself, so the camp's references to its items hold. Every step
 * checks before it writes, so a refusal leaves `save` as it was; a GUARDED one is run over a snapshot of the save, put
 * back whole if it refuses or throws (the items then new objects: the screen redraws from the save), and refused
 * without running where the snapshot can't be taken. The caller writes the save.
 */
export function commit(save: Save, action: SaveAction, env: ActionEnv = {}): ActionResult {
  if (!GUARDED.has(action.kind)) {
    const step = run(save, action, env);
    return step.ok ? { ok: true, save, done: step.done, drew } : { ok: false, save, error: step.error };
  }
  let before: Save;
  try {
    before = structuredClone(save);
  } catch (error) {
    if (error instanceof Error && error.name === 'DataCloneError') return { ok: false, save, error: 'uncopyable' };
    throw error;
  }
  let step: Step;
  try {
    step = run(save, action, env);
  } catch (error) {
    restore(save, before);
    throw error;
  }
  if (step.ok) return { ok: true, save, done: step.done, drew };
  restore(save, before);
  return { ok: false, save, error: step.error };
}

/** `save` made `before` again, in place: its fields as they were, any it gained gone. */
function restore(save: Save, before: Save) {
  for (const key of Object.keys(save)) if (!(key in before)) delete (save as unknown as Record<string, unknown>)[key];
  Object.assign(save, before);
}

/** Thrown while a step still looks for its item, before it has written anything: an id that names two. */
class Ambiguous extends Error {}

/** Whether the last step run drew from its seed (ActionResult.drew). */
let drew = false;

/** `action`'s step on `save`, every draw from its seed. */
function run(save: Save, action: SaveAction, env: ActionEnv): Step {
  const random = new SimRandom(action.seed);
  const gearOf = (env.gear ?? heroGear)(save);
  drew = false;
  const step = () =>
    drawingFrom(
      () => {
        drew = true;
        return random.next();
      },
      () => (drafting(save, action, env) ? no('busy') : STEPS[action.kind](save, action as never, gearOf, env)),
    );
  try {
    if (action.stamp === undefined) return step();
    let made = 0;
    return makingIds(() => onlineId(action.seed, action.stamp!, made++), step);
  } catch (error) {
    if (error instanceof Ambiguous) return no('ambiguous');
    throw error;
  }
}

/** The re-draft's own steps (HOR-7599): the only actions taken while one is open. */
const REDRAFT_KINDS: ReadonlySet<ActionKind> = new Set<ActionKind>(['redraftOpen', 'redraftPick', 'redraftBanish', 'redraftReroll', 'redraftSkip', 'redraftDone']);

/** The hand's actions that name no class: on the held item, whose hero is the one who picked it up (`cursor.cls`). */
const HELD_KINDS: ReadonlySet<ActionKind> = new Set<ActionKind>(['putBack', 'discardHeld', 'sellHeld']);

/** Whether `action` is held back by its hero's re-draft open (HOR-7599): hers, not one of its steps. */
function drafting(save: Save, action: SaveAction, env: ActionEnv): boolean {
  if (!env.redrafts || REDRAFT_KINDS.has(action.kind)) return false;
  const cls = 'cls' in action ? action.cls : HELD_KINDS.has(action.kind) ? save.cursor?.cls : undefined;
  return !!cls && !!env.redrafts[cls];
}

/** A re-draft step's answer: the re-draft open after it, or done with the points it freed; refused where it is. */
const drafted = (after: RedraftAfter | null): Step => (after ? done({ redraft: after.open, ...(after.freed && { count: after.freed }) }) : no('rule'));

/**
 * Whether a trade window's `shopShown` would roll anything: her stock, her Imbue's base, her gamble (or one kept from
 * before HOR-5561, which meta.ts ensureGamble rolls again) or Akara's caster weapons, where the window shows them. The
 * screen sends the action only then, so a window's redraw costs nothing.
 */
export function shopMissing(save: Save, { cls, stock, imbue, gamble, akara }: Omit<Extract<ActionBody, { kind: 'shopShown' }>, 'kind'>): boolean {
  if (stock && !save.stockByClass[cls]) return true;
  if (imbue && !save.imbueByClass?.[cls]) return true;
  const offer = save.gambleByClass[cls];
  if (gamble && !(offer && offer.every(isGambleSlot))) return true;
  return akara && !save.akaraByClass?.[cls];
}

type StepFn<K extends ActionKind> = (save: Save, action: Extract<ActionBody, { kind: K }>, gearOf: DollGear, env: ActionEnv) => Step;

// ——— Finding items by id ———

/**
 * The one item with id `id` among `lists` (at `cell`, where the action says where it lies), or null for none. Two or
 * more: the step stops, refused 'ambiguous' (run), before it has written anything.
 */
function byId(lists: readonly (readonly Item[] | undefined)[], id: string, cell?: Cell): Item | null {
  const found = lists.flatMap((items) => items ?? []).filter((item) => item.id === id && (!cell || (item.at?.x === cell.x && item.at?.y === cell.y)));
  if (found.length > 1) throw new Ambiguous(id);
  return found[0] ?? null;
}

/** Whether the stacks in `items` take the whole of the stackable `item` (items.ts fillStacks would leave none). */
function stacksTake(items: readonly Item[], item: Item): boolean {
  if (!isStackable(item)) return false;
  let room = 0;
  for (const stack of items) if (stack !== item && sameStack(stack, item) && stackCount(stack) < STACK_MOST) room += STACK_MOST - stackCount(stack);
  return room >= stackCount(item);
}

/**
 * Where `item` goes when moved into the stash with `page` open (2027-01-02): D2R's routing to the Gems tab. A jewel
 * goes to the Gems tab whenever it has room, whichever page is open (from Uniques, no room is a refusal); a non-jewel
 * sent to the Gems page goes to the first numbered shared tab with room. Read-only room checks: a refusal leaves the
 * save byte-for-byte unchanged.
 */
function stashRoute(save: Save, item: Item, page: StashPage): StashTab | 'uniques' | 'tabRoom' {
  if (page === 'uniques') return isJewel(item) ? (roomFor(save.stashTabs[GEMS_TAB] ?? [], item, STASH) ? GEMS_TAB : 'tabRoom') : 'uniques';
  if (page === GEMS_TAB) {
    if (stashTabAccepts(GEMS_TAB, item)) return GEMS_TAB;
    // A bound quest item goes to the hero's own tab, the only one it may lie on (boundGrid, HOR-1636).
    if (isBound(item)) return 'personal';
    for (const tab of SHARED_TABS) {
      const list = save.stashTabs[tab] ?? [];
      if (roomFor(list, item, STASH) || stacksTake(list, item)) return tab;
    }
    return 'tabRoom';
  }
  if (isJewel(item) && roomFor(save.stashTabs[GEMS_TAB] ?? [], item, STASH)) return GEMS_TAB;
  return page;
}

/** `cls`'s grid `grid` as it lies, for looking only: none made where the save has none yet. */
function listOf(save: Save, cls: ClassName, grid: GridName): readonly Item[] {
  if (grid === 'charms') return save.charmsByClass?.[cls] ?? [];
  if (grid === 'inventory') return save.inventoryByClass[cls] ?? [];
  return save.stashTabs[grid === 'personal' ? cls : grid] ?? [];
}

/** The grids `cls`'s screen reaches: her inventory, and with `stash` the stash's tabs. */
const reach = (stash: boolean): (Exclude<GridName, 'charms'>)[] => (stash ? ['inventory', ...STASH_TABS] : ['inventory']);

/** `owner`'s gear for `cls`, or null where that doll wears nothing now. */
const dollOf = (gearOf: DollGear, cls: ClassName, owner: GearOwner) => gearOf(cls, owner);

/** A doll's gear changed: an edited save checked again (HOR-2926), as Game.changeGear and the merc's change did. */
function gearChanged(save: Save, cls: ClassName, owner: GearOwner): GearChange[] {
  legitAgain(save);
  return [{ cls, owner }];
}

/**
 * What putting `item` on in `slot` of `gear`'s doll takes off (the slot, and a shield for a two-handed weapon or the
 * other way round, as in D2), or null where its owner can't wear it (Game.wearable's rule).
 */
function wearable(item: Item, slot: EquipSlot, gear: { worn: Equipped; doll: { canWear(item: Item): boolean; displaced(item: Item, worn: Equipped, slot: EquipSlot): EquipSlot[] } }): EquipSlot[] | null {
  if (!gear.doll.canWear(item)) return null;
  return [slot, ...gear.doll.displaced(item, gear.worn, slot)];
}

/**
 * The item in hand put down on `target` (HOR-4663, Game.socketWith's rule): a jewel into its first empty socket, or on a
 * filled `socket` in place of the jewel there, which comes up into the hand (HOR-6137); Larzuk's Essence giving it
 * sockets (lifted to use alone, Held.use) or joining its stack. 'no' where none of that applies: the hand swaps as
 * any put down does. A refusal of Larzuk's Essence is a refusal of the whole put down.
 */
function socketWith(save: Save, held: Held, target: Item, socket: number | undefined): 'no' | Step {
  const { item } = held;
  if (isJewel(item) && socket !== undefined && target.socketed?.[socket]) {
    const old = replaceJewel(target, item, socket)!;
    save.cursor = { item: old, cls: held.cls, from: held.from };
    return done({ item: target, into: true });
  }
  if (isJewel(item)) {
    if (!hasEmptySocket(target)) return 'no';
    socketJewel(target, item);
    delete save.cursor;
    return done({ item: target, into: true });
  }
  if (!isEssence(item)) return 'no';
  if (isEssence(target)) {
    if (!sameStack(target, item) || stackCount(target) >= STACK_MOST) return 'no';
    if (fillStacks([target], item) === 0) delete save.cursor;
    return done({ item, into: true });
  }
  if (!held.use) return 'no';
  const refused = socketRefusal(target);
  if (refused) return no(`socket:${refused}`);
  target.sockets = larzukSockets(target);
  const left = stackCount(item) - 1;
  if (left > 0) setCount(item, left);
  else delete save.cursor;
  return done({ item: target, sockets: target.sockets, into: true });
}

// ——— The steps ———

/** Every step, by kind. Exported for tests alone, which put a broken one in its place to force a half-done step. */
export const STEPS: { [K in ActionKind]: StepFn<K> } = {
  // An item off a grid, the paper doll, the Charms window or the Uniques tab into the hand.
  pickUp(save, { cls, item: id, from }, gearOf) {
    if (save.cursor) return no('busy');
    if ('slot' in from) {
      const owner = ownerOf(from);
      const gear = dollOf(gearOf, cls, owner);
      const item = gear?.worn[from.slot];
      if (!gear || !item || item.id !== id) return no('gone');
      delete gear.worn[from.slot];
      save.cursor = { item, cls, from };
      return done({ item, gear: gearChanged(save, cls, owner) });
    }
    if ('grid' in from && from.grid === 'charms') {
      const item = byId([charmsOf(save, cls)], id, from);
      if (!item) return no('gone');
      lift(gridItems(save, cls, 'charms'), item);
      save.cursor = { item, cls, from };
      return done({ item, gear: gearChanged(save, cls, HERO) });
    }
    if ('uniques' in from) {
      const item = byId([save.uniques], id);
      if (!item || !takeUnique(save, item)) return no('gone');
      save.cursor = { item, cls, from };
      return done({ item });
    }
    // The essences' count is no grid (HOR-8315): Larzuk's Essence comes off it to use alone (liftToUse).
    if ('essences' in from) return no('gone');
    const item = byId([listOf(save, cls, from.grid)], id, from);
    if (!item || !lift(gridItems(save, cls, from.grid), item)) return no('gone');
    save.cursor = { item, cls, from };
    return done({ item });
  },

  // The item in hand put down on a grid at `cell`: on free cells, or swapped for the one under it, or into it (a jewel,
  // Larzuk's Essence). The Charms window takes charms alone, one Gheed's Fortune, and counts what lies in it (HOR-1367).
  putDown(save, { cls, grid: name, cell, socket }) {
    const held = save.cursor;
    if (!held) return no('empty');
    // The grid looked at as it lies, made only once the put down passes: a refusal leaves no empty list behind.
    if (name === 'charms') {
      const drop = dropAt(listOf(save, cls, 'charms') as Item[], held.item, cell, CHARMS);
      if (!drop.fits) return no('fit');
      const refused = held.cls === cls ? charmRefusal(save, cls, held.item, drop.swap) : 'charm';
      if (refused) return no(refused);
      const charms = gridItems(save, cls, 'charms');
      const at = drop.swap?.at;
      if (drop.swap && at) {
        lift(charms, drop.swap);
        save.cursor = { item: drop.swap, cls, from: { grid: 'charms', ...at } };
      } else delete save.cursor;
      put(charms, held.item, cell);
      return done({ item: held.item, gear: gearChanged(save, cls, HERO) });
    }
    if (isBound(held.item) && (!boundGrid(name) || held.cls !== cls)) return no('bound');
    const drop = dropAt(listOf(save, cls, name) as Item[], held.item, cell, gridSize(name));
    // An essence never lies on a grid (HOR-8315): onto an item it sockets (Larzuk's) or stacks with, else back into the
    // count, wherever it's put down.
    if (isEssence(held.item)) {
      if (drop.fits && drop.swap) {
        const into = socketWith(save, held, drop.swap, socket);
        if (into !== 'no') return into;
      }
      delete save.cursor;
      intoCount(save, held.item);
      return done({ item: held.item, into: true });
    }
    if (name === GEMS_TAB && !isJewel(held.item)) return no('jewels');
    if (!drop.fits) return no('fit');
    if (drop.swap) {
      const into = socketWith(save, held, drop.swap, socket);
      if (into !== 'no') return into;
    }
    const items = gridItems(save, cls, name);
    const swap = drop.swap;
    const at = swap?.at;
    if (swap && at) {
      lift(items, swap);
      save.cursor = { item: swap, cls, from: { grid: name, ...at } };
    } else delete save.cursor;
    put(items, held.item, cell);
    return done({ item: held.item });
  },

  // The item in hand onto `owner`'s slot: worn, what the slot held up into the hand and anything more it takes off into
  // the inventory; a jewel or Larzuk's Essence into the worn item there.
  wear(save, { cls, owner, slot, socket }, gearOf) {
    const held = save.cursor;
    const gear = dollOf(gearOf, cls, owner);
    if (!gear) return no('gone');
    const target = held && gear.worn[slot];
    if (held && (isJewel(held.item) || isEssence(held.item))) {
      const into = target ? socketWith(save, held, target, socket) : 'no';
      if (into === 'no') return no('fit');
      if (into.ok) into.done.gear = gearChanged(save, cls, owner);
      return into;
    }
    if (!held) return no('empty');
    if (!gear.doll.fits(held.item, slot)) return no('fit');
    const { item } = held;
    const freed = wearable(item, slot, gear);
    if (!freed) return no('wear');
    const off = freed.flatMap((s) => (gear.worn[s] ? [{ slot: s, item: gear.worn[s]! }] : []));
    const [hand, ...rest] = [...off.filter((o) => o.slot === slot), ...off.filter((o) => o.slot !== slot)];
    const bag = [...gridItems(save, cls, 'inventory')];
    if (!stow(bag, rest.map((o) => o.item), INVENTORY)) return no('swapRoom');
    save.inventoryByClass[cls] = bag;
    for (const s of freed) delete gear.worn[s];
    gear.worn[slot] = item;
    if (hand) save.cursor = { item: hand.item, cls, from: slotOrigin(hand.slot, owner) };
    else delete save.cursor;
    return done({ item, gear: gearChanged(save, cls, owner) });
  },

  // Right-click (a finger's hold): `item` on from the inventory, or with `stash` a tab of the stash or the Uniques tab;
  // what comes off goes where it lay. Quest items, charms, essences and jewels are the screen's other actions.
  equip(save, { cls, owner, item: id, slot: at, stash }, gearOf) {
    const gear = dollOf(gearOf, cls, owner);
    if (!gear) return no('gone');
    const found = byId([...reach(stash).map((grid) => listOf(save, cls, grid)), stash ? save.uniques : undefined], id);
    if (!found) return no('gone');
    const item = found;
    if (item.type === 'quest' || isCharm(item) || isEssence(item) || isJewel(item)) return no('fit');
    const slot = at && gear.doll.fits(item, at) ? at : gear.doll.slotFor(item, gear.worn);
    const freed = wearable(item, slot, gear);
    if (!freed) return no('wear');
    const tab = stash ? stashTabOf(save, cls, item) : null;
    const kept = stash && isKept(save, item);
    const grid: Exclude<GridName, 'charms'> = tab ?? 'inventory';
    const rest = gridItems(save, cls, grid).filter((i) => i !== item);
    if (!stow(rest, freed.flatMap((s) => gear.worn[s] ?? []), gridSize(grid), kept ? undefined : item.at)) return no('swapRoom');
    if (kept) takeUnique(save, item);
    if (tab) save.stashTabs[tab === 'personal' ? cls : tab] = rest;
    else save.inventoryByClass[cls] = rest;
    delete item.at;
    for (const s of freed) delete gear.worn[s];
    gear.worn[slot] = item;
    return done({ item, gear: gearChanged(save, cls, owner) });
  },

  // A worn item off `owner`'s slot into the inventory's first free cell.
  unequip(save, { cls, owner, slot }, gearOf) {
    const gear = dollOf(gearOf, cls, owner);
    const item = gear?.worn[slot];
    if (!gear || !item) return no('gone');
    const bag = gridItems(save, cls, 'inventory');
    const cell = roomFor(bag, item, INVENTORY);
    if (!cell) return no('full');
    delete gear.worn[slot];
    put(bag, item, cell);
    return done({ item, gear: gearChanged(save, cls, owner) });
  },

  // A charm right-clicked (HOR-1367): from the inventory or the open stash tab into the Charms window's first free cell,
  // or out of it into the inventory's.
  moveCharm(save, { cls, item: id, stash }) {
    const charms = gridItems(save, cls, 'charms');
    const inCharms = byId([charms], id);
    if (inCharms) {
      const bag = gridItems(save, cls, 'inventory');
      const cell = roomFor(bag, inCharms, INVENTORY);
      if (!cell) return no('full');
      lift(charms, inCharms);
      put(bag, inCharms, cell);
      return done({ item: inCharms, gear: gearChanged(save, cls, HERO) });
    }
    const item = byId(reach(stash).map((grid) => listOf(save, cls, grid)), id);
    if (!item) return no('gone');
    const tab = stash ? stashTabOf(save, cls, item) : null;
    const from = tab ? stashTab(save, cls, tab) : gridItems(save, cls, 'inventory');
    if (!from.includes(item)) return no('gone');
    const refused = charmRefusal(save, cls, item);
    if (refused) return no(refused);
    const cell = roomFor(charms, item, CHARMS);
    if (!cell) return no('charmRoom');
    lift(from, item);
    put(charms, item, cell);
    return done({ item, gear: gearChanged(save, cls, HERO) });
  },

  // Ctrl-click (HOR-145, HOR-405): an inventory item into the stash's open tab, the Uniques tab into its place, with
  // D2R's routing to the Gems tab (2027-01-02): a jewel goes to Gems whenever there is room, a non-jewel sent to Gems
  // to the first numbered shared tab with room.
  toStash(save, { cls, item: id, page }) {
    const item = byId([listOf(save, cls, 'inventory')], id);
    if (!item) return no('gone');
    const carried = gridItems(save, cls, 'inventory');
    const target = stashRoute(save, item, page);
    if (target === 'tabRoom') return no('tabRoom');
    if (target === 'uniques') {
      if (!uniqueSlot(item)) return no('unique');
      if (!placeFree(save, item)) return no(betterTwin(save, item) ? 'better' : 'twin');
      // Onto the tab first, off the inventory once it lies there (HOR-7713): never off one and onto neither.
      if (keepUnique(save, item) !== null) return no('twin');
      lift(carried, item);
      return done({ item });
    }
    if (isBound(item) && !boundGrid(target)) return no('bound');
    const tab = gridItems(save, cls, target);
    // Larzuk's Essence joins the stacks there with room first (HOR-4663): whole, or what they don't take into a cell,
    // checked before a stack is touched.
    if (stacksTake(tab, item)) {
      fillStacks(tab, item);
      lift(carried, item);
      return done({ item });
    }
    const cell = roomFor(tab, item, STASH);
    if (!cell) return no('tabRoom');
    fillStacks(tab, item);
    lift(carried, item);
    put(tab, item, cell);
    return done({ item });
  },

  // Ctrl-click in the stash: a tab's item, or the Uniques tab's, into the inventory.
  fromStash(save, { cls, item: id }) {
    const item = byId([...STASH_TABS.map((tab) => listOf(save, cls, tab)), save.uniques], id);
    if (!item) return no('gone');
    const tab = stashTabOf(save, cls, item);
    const kept = isKept(save, item);
    if (!tab && !kept) return no('gone');
    const carried = gridItems(save, cls, 'inventory');
    // Larzuk's Essence joins the inventory's stacks with room first (HOR-4663), checked before a stack is touched.
    if (tab && stacksTake(carried, item)) {
      fillStacks(carried, item);
      lift(gridItems(save, cls, tab), item);
      return done({ item });
    }
    const cell = roomFor(carried, item, INVENTORY);
    if (!cell) return no('full');
    if (tab) {
      fillStacks(carried, item);
      lift(gridItems(save, cls, tab), item);
    } else takeUnique(save, item);
    put(carried, item, cell);
    return done({ item });
  },

  // A phone's Stash or Inventory button (HOR-2256): the item in hand across, as Ctrl-click moves one, with D2R's
  // routing to the Gems tab (2027-01-02).
  moveHeld(save, { cls, page }) {
    const held = save.cursor;
    if (!held) return no('empty');
    // An essence goes back into the count (HOR-8315), never onto a grid.
    if (intoCount(save, held.item)) {
      delete save.cursor;
      return done({ item: held.item, into: true });
    }
    if (heldFromStash(held.from)) {
      const existing = save.inventoryByClass[cls] ?? [];
      if (stacksTake(existing, held.item)) {
        fillStacks(gridItems(save, cls, 'inventory'), held.item);
        delete save.cursor;
        return done({ item: held.item });
      }
      const cell = roomFor(existing, held.item, INVENTORY);
      if (!cell) return no('full');
      const carried = gridItems(save, cls, 'inventory');
      delete save.cursor;
      fillStacks(carried, held.item);
      put(carried, held.item, cell);
      return done({ item: held.item });
    }
    const target = stashRoute(save, held.item, page);
    if (target === 'tabRoom') return no('tabRoom');
    if (target === 'uniques') return STEPS.keepHeld(save, { kind: 'keepHeld', cls }, heroGear(save), {});
    if (isBound(held.item) && (!boundGrid(target) || held.cls !== cls)) return no('bound');
    const existing = listOf(save, cls, target) as Item[];
    if (stacksTake(existing, held.item)) {
      fillStacks(gridItems(save, cls, target), held.item);
      delete save.cursor;
      return done({ item: held.item });
    }
    const cell = roomFor(existing, held.item, STASH);
    if (!cell) return no('tabRoom');
    const tab = gridItems(save, cls, target);
    delete save.cursor;
    fillStacks(tab, held.item);
    put(tab, held.item, cell);
    return done({ item: held.item });
  },

  // The item in hand put down on the Uniques tab (HOR-846): into its place, or a better twin swapped in with the kept
  // one up into the hand (HOR-3896); any other twin refused (HOR-3135).
  keepHeld(save, { cls }) {
    const held = save.cursor;
    if (!held) return no('empty');
    if (!uniqueSlot(held.item)) return no('unique');
    if (keepUnique(save, held.item) === 'taken') {
      const old = swapTwin(save, held.item);
      if (!old) return no('twin');
      save.cursor = { item: old, cls, from: held.from };
      return done({ item: held.item, swapped: 'hand' });
    }
    delete save.cursor;
    return done({ item: held.item });
  },

  // A twin in the inventory or a stash tab swapped for the Uniques tab's copy when it rolls better (HOR-3896): it goes
  // in, and the kept one into the cell it left (or the grid's first free one).
  swapTwin(save, { cls, item: id }) {
    const twin = byId(reach(true).map((grid) => listOf(save, cls, grid)), id);
    if (!twin) return no('gone');
    const tab = stashTabOf(save, cls, twin);
    const list = tab ? stashTab(save, cls, tab) : gridItems(save, cls, 'inventory');
    const at = twin.at;
    if (!at || !list.includes(twin)) return no('gone');
    const kept = keptCopy(save, twin);
    if (!kept || !rollsBetter(twin, kept)) return no('twin');
    // Where the kept one goes once the twin is off its grid, found before anything moves: a runeword's copies can stand
    // on bases of other sizes, so where the twin lay if it fits there, else the grid's first free cell; with none,
    // nothing moves (Game.swapIn undid the swap there).
    const size = tab ? STASH : INVENTORY;
    const rest = list.filter((it) => it !== twin);
    const there = dropAt(rest, kept, at, size);
    const cell = there.fits && !there.swap ? at : roomFor(rest, kept, size);
    if (!cell) return no('tabRoom');
    swapTwin(save, twin);
    lift(list, twin);
    put(list, kept, cell);
    return done({ item: twin, swapped: 'place' });
  },

  // The stash's Collect button (HOR-3896): every unique, set item and runeword the Uniques tab lacks, into its place,
  // from the inventory alone (HOR-8407): a copy set apart on a stash tab stays there.
  collectAll(save, { cls }) {
    if (toCollect(save, listOf(save, cls, 'inventory')).length === 0) return no('nothing');
    const went = collectAll(save, [gridItems(save, cls, 'inventory')]);
    return done({ item: went[0], count: went.length });
  },

  // The Gems tab's Collect gems button (2027-01-02): every jewel in the hero's inventory into the Gems tab, in
  // inventory order, until it is full; what doesn't fit stays in the inventory. Refused with none in the bag or no room.
  collectGems(save, { cls }) {
    if (inventoryJewels(save, cls).length === 0) return no('nothing');
    const moved = collectJewels(save, cls);
    if (!moved.length) return no('tabRoom');
    return done({ item: moved[0], count: moved.length });
  },

  // Sort or compact one of the hero's grids (gridSort.ts): inventory, Charms window or a stash tab. Refused with the
  // hand full, and when the grid is empty or already packed as it would be.
  sortGrid(save, { cls, grid, mode }) {
    if (grid !== 'inventory' && grid !== 'charms' && !(STASH_TABS as readonly string[]).includes(grid)) return no('rule');
    if (save.cursor) return no('busy');
    if (listOf(save, cls, grid).length === 0) return no('nothing');
    return applyGridSort(gridItems(save, cls, grid), gridSize(grid), mode, grid === 'charms') ? done() : no('nothing');
  },

  // Right-click on Larzuk's Essence (HOR-4663): one off its stack into the hand to use.
  liftToUse(save, { cls, item: id, stash }) {
    if (save.cursor) return no('busy');
    // Off the essences' count (HOR-8315): Larzuk's Essence alone, one off its stack, or the stack of one whole.
    const counted = countStack(save, id);
    if (counted) {
      if (!isLarzuk(counted)) return no('gone');
      const one = takeOne(counted);
      if (!one) dropStack(save, counted);
      save.cursor = { item: one ?? counted, cls, from: { essences: true }, use: true };
      return done({ item: one ?? counted });
    }
    const stack = byId(reach(stash).map((grid) => listOf(save, cls, grid)), id);
    if (!stack?.at) return no('gone');
    const tab = stash ? stashTabOf(save, cls, stack) : null;
    const name: GridName = tab ?? 'inventory';
    const items = gridItems(save, cls, name);
    if (!items.includes(stack)) return no('gone');
    const from = { grid: name, ...stack.at };
    const one = takeOne(stack);
    if (!one) lift(items, stack);
    save.cursor = { item: one ?? stack, cls, from, use: true };
    return done({ item: one ?? stack });
  },

  // The item in hand back where it came from (HOR-181): its slot, its cells, else the first room (meta.ts putBackTo).
  putBack(save, _action, gearOf) {
    const held = save.cursor;
    if (!held) return no('empty');
    // A doll that still wears, or the Charms window: its owner's gear changes, as Game.putBack's change did.
    const owner = 'slot' in held.from ? ownerOf(held.from) : null;
    const doll = owner !== null && !!gearOf(held.cls, owner);
    const charms = 'grid' in held.from && held.from.grid === 'charms';
    const back = putBackTo(save, gearOf);
    const gear = doll ? gearChanged(save, held.cls, owner!) : charms ? gearChanged(save, held.cls, HERO) : undefined;
    return done({ item: held.item, worn: back.worn, ...(back.aside !== undefined && { aside: back.aside }), ...(gear && { gear }) });
  },

  // The item in hand let go of between runs, where there's no ground (Wirt's Leg, HOR-1271; a Codex, HOR-2939): gone.
  discardHeld(save) {
    const held = save.cursor;
    if (!held) return no('empty');
    // Only what Game.dropAction lets go of between runs: Wirt's Leg, a Codex, a spent quest item's copy (HOR-2982).
    if (heldBound(save, held.cls, held.item) || !(isWirtsLeg(held.item) || isCodex(held.item) || spentCopy(save, held.cls, held.item))) return no('rule');
    delete save.cursor;
    return done({ item: held.item });
  },

  // A trade window opens: what it shows that isn't rolled yet is rolled now, from the action's seed (Charsi's stock,
  // her Imbue's base, her gamble, Akara's caster weapons), as meta.ts stockFor and the rest roll them.
  shopShown(save, { cls, stock, imbue, gamble, akara }) {
    let rolled = false;
    if (stock) rolled = ensureStock(save, cls) || rolled;
    if (imbue) rolled = ensureImbue(save, cls) || rolled;
    if (gamble) rolled = ensureGamble(save, cls) || rolled;
    if (akara && !save.akaraByClass?.[cls]) {
      akaraStockFor(save, cls);
      rolled = true;
    }
    return done(rolled ? {} : { same: true });
  },

  // One of Charsi's ranks (meta.ts buyRank), or up to `count` together with its bulk price (meta.ts buyRanks).
  buyRank(save, { id, count }) {
    if (count !== undefined) {
      if (!Number.isInteger(count) || count < 1 || count > MAX_BULK_RANKS) return no('rule');
      if (count > 1) {
        const { bought, spent } = buyRanks(save, id, count);
        return bought > 0 ? done({ bought, spent }) : no('gold');
      }
    }
    return buyRank(save, id) ? done() : no('gold');
  },

  // An item of Charsi's stock into the hero's inventory, at its first free cell, at her price less the hero's discount.
  buyStock(save, { cls, item: id }) {
    const stock = save.stockByClass[cls];
    const item = byId([stock], id);
    if (!stock || !item) return no('gone');
    const cost = vendorPrice(save, cls, buyPrice(item));
    if (save.gold < cost) return no('gold');
    const cell = roomFor(listOf(save, cls, 'inventory') as Item[], item, INVENTORY);
    if (!cell) return no('room');
    save.gold -= cost;
    // Its first free cell, as stow lays a ware.
    put(gridItems(save, cls, 'inventory'), boughtFor(item, cost), cell);
    save.stockByClass[cls] = stock.filter((it) => it !== item);
    return done({ item, price: cost });
  },

  // One of Akara's caster weapons (HOR-3298), at Charsi's prices.
  buyAkara(save, { cls, item: id }) {
    const stock = save.akaraByClass?.[cls];
    const item = byId([stock], id);
    if (!stock || !item) return no('gone');
    const cost = vendorPrice(save, cls, buyPrice(item));
    if (save.gold < cost) return no('gold');
    const cell = roomFor(listOf(save, cls, 'inventory') as Item[], item, INVENTORY);
    if (!cell) return no('room');
    save.gold -= cost;
    put(gridItems(save, cls, 'inventory'), boughtFor(item, cost), cell);
    save.akaraByClass = { ...save.akaraByClass, [cls]: stock.filter((it) => it !== item) };
    return done({ item, price: cost });
  },

  // One of Akara's potions for the next fresh run's belt (akaraWares.ts buyPotion), as many as the worn belt holds.
  buyPotion(save, { cls, potion }) {
    const rows = beltRows(save.equippedByClass[cls]?.belt?.base);
    const refused = potionRefusal(save, cls, potion, rows);
    if (refused) return no(refused);
    return buyPotion(save, cls, potion, rows) ? done() : no('rule');
  },

  // Charsi's Buy Back (HOR-261, meta.ts buyBack): `buyer` (null: the menu's window) buys a sold item back.
  buyBack(save, { buyer, item: id }, _gear, env) {
    // A Stone of Jordan spent on the Clone isn't on her page (meta.ts soldItems, HOR-9205): 'gone', but for an old
    // build's own run (ActionEnv `oldBuild`).
    const keepSpent = env.oldBuild === true;
    const sold = soldItems(save, keepSpent);
    const found = byId([sold.map((entry) => entry.item)], id);
    const entry = found && sold.find((it) => it.item === found);
    if (!entry) return no('gone');
    const price = vendorPrice(save, buyer, buyPrice(entry.item));
    if (save.gold < price) return no('gold');
    if (!buybackRoom(save, entry, buyer)) return no('room');
    const item = buyBack(save, entry, buyer, keepSpent);
    return item ? done({ item, price }) : no('rule');
  },

  // Shift-click: an inventory item sold to Charsi (meta.ts sellTo). Wirt's Leg and Cain's quest items stay.
  sell(save, { cls, item: id }) {
    const item = byId([listOf(save, cls, 'inventory')], id);
    if (!item) return no('gone');
    if (isWirtsLeg(item) || heldBound(save, cls, item)) return no('sale');
    const carried = gridItems(save, cls, 'inventory');
    lift(carried, item);
    const price = sellTo(save, cls, item);
    // A Stone of Jordan with her Terror tiers open calls the Clone, and counts (clone.ts sojSold, HOR-7599).
    const soj = sojSold(save, cls, item);
    return done({ item, price, ...(soj && { soj }) });
  },

  // The item in hand put down on her panel (meta.ts sellHeld).
  sellHeld(save) {
    const sale = sellHeld(save);
    if (sale === 'refused') return no('sale');
    if (!sale) return no('empty');
    const soj = sojSold(save, sale.cls, sale.item);
    return done({ item: sale.item, price: sale.price, ...(soj && { soj }) });
  },

  // A gamble (HOR-173, meta.ts gambleOn): one of her offer's places, paid, rolled from the action's seed into the
  // hero's inventory.
  gamble(save, { cls, item: id }) {
    const offered = byId([save.gambleByClass[cls]], id);
    if (!offered) return no('gone');
    const cost = vendorPrice(save, cls, gamblePrice(offered, gambleLevel(save, cls).clvl));
    if (save.gold < cost) return no('gold');
    // Room first: the gambled item is on the offered base (items.ts gamble), so it takes the cell the base would.
    const cell = roomFor(listOf(save, cls, 'inventory') as Item[], offered, INVENTORY);
    if (!cell) return no('room');
    save.gold -= cost;
    const item = gambleOn(save, cls, offered, cost);
    put(gridItems(save, cls, 'inventory'), item, cell);
    return done({ item, price: cost });
  },

  // Her gamble's Reroll (HOR-2351): other bases, free.
  rerollGamble(save, { cls }) {
    rerollGamble(save, cls);
    return done();
  },

  // Charsi's Imbue (HOR-380, meta.ts imbueOn): her white base made one of its uniques (a rare where it has none, HOR-5887) into the hero's inventory.
  imbue(save, { cls }) {
    // Her window rolled the base as it showed it (shopShown); with none there's nothing shown to imbue. Her gold (or a
    // Horadric Malus, HOR-1636) and the room checked here as imbueOn checks them, before it rolls or writes.
    const base = save.imbueByClass?.[cls];
    if (!base) return no('gone');
    const malus = takeMalus(save, cls, false);
    if (!malus && save.gold < imbueCost(save, cls, base)) return no('gold');
    if (!roomFor(listOf(save, cls, 'inventory') as Item[], base, INVENTORY)) return no('room');
    const item = imbueOn(save, cls);
    if (!item) throw new Error('imbue: imbueOn refused what its checks passed');
    return done({ item, ...(!malus && { price: item.paid }) });
  },

  // Stat points placed on the camp's character screen (HOR-2900, meta.ts spendCampPoints).
  spendPoints(save, { cls, attribute, n }) {
    const put = spendCampPoints(save, cls, attribute, n);
    return put > 0 ? done({ count: put }) : no('rule');
  },

  // Akara's reset (HOR-1127, meta.ts resetHero): free or paid, her bank and saved run re-drafted after. The build she
  // had is kept to restore (HOR-7957, buildKept.ts), but an edited save's or one past D2's stat points (pointsOver).
  akaraReset(save, { cls }) {
    const before = beforeRedraft(save, cls);
    const keeps = !pointsOver(save, cls) && !save.leaderboard?.edited;
    const reset = resetHero(save, cls);
    if (!reset) return no('gold');
    if (before && keeps) keepBuild(save, cls, before);
    else dropKept(save, cls);
    return done({ reset });
  },

  // Akara restores the build from before the hero's last re-draft (HOR-7957, buildKept.ts restoreBuild): the one the
  // save keeps, while her bank stands where the re-draft left it; free. Refused with none (`nothing`).
  restoreBuild(save, { cls }) {
    const restored = restoreBuild(save, cls);
    if (!restored) return no('nothing');
    legitAgain(save);
    return done({ restored: { run: restored.run }, ...(restored.freed && { count: restored.freed }) });
  },

  // Akara's stats-only reset (HOR-8314, meta.ts resetHeroStats): the re-draft's price, every stat point placed back to
  // spend, her skills kept. Nothing to give back (or no bank) is `nothing`, before any gold is looked at.
  akaraStats(save, { cls }) {
    if (!statsToReset(save, cls)) return no('nothing');
    // The build she had is kept to restore (HOR-7957, buildKept.ts), as her re-draft keeps it.
    const before = beforeRedraft(save, cls);
    const keeps = !pointsOver(save, cls) && !save.leaderboard?.edited;
    const reset = resetHeroStats(save, cls);
    if (!reset) return no('gold');
    if (before && keeps) keepBuild(save, cls, before);
    else dropKept(save, cls);
    return done({ reset });
  },

  // Akara's start over (HOR-2277): her saved run ended first (HOR-2387), then back to level 1 (meta.ts restartHero).
  akaraRestart(save, { cls }) {
    if (!redraftTarget(save, cls, true)) return no('rule');
    endHeroRun(save, cls);
    if (!restartHero(save, cls)) return no('rule');
    dropKept(save, cls);
    return done();
  },

  // Akara swaps a retired hero back in (HOR-2277): her saved run ended first, then meta.ts swapRetired.
  akaraSwap(save, { cls, index }) {
    endHeroRun(save, cls);
    if (!swapRetired(save, cls, index)) return no('rule');
    dropKept(save, cls);
    return done();
  },

  // Cain hands over the rewards he holds for her (cainRewards.ts handOver): each that fits into her inventory.
  cainHandOver(save, { cls }) {
    const handover = handOver(save, cls);
    return done({ given: handover.given, waiting: handover.waiting, ...(!handover.given.length && { same: true as const }) });
  },

  // Akara's word of the Search for Cain (HOR-1634, HOR-7599: cainSearch.ts akaraWord): the rings she owes, as the room
  // allows (each rolled from the action's seed), the Scroll of Inifuss taken and the Key given back, or the quest asked.
  akaraSearch(save, { cls }) {
    const word = akaraWord(save, cls);
    if (!word) return no('nothing');
    if (word === 'ring') {
      const handover = giveRings(save, cls);
      return done({ search: word, given: handover.given, waiting: handover.waiting, ...(!handover.given.length && { same: true as const }) });
    }
    if (word === 'translate') {
      const key = translate(save, cls);
      return done({ search: word, ...(key && { item: key }) });
    }
    markAsked(save, cls);
    return done({ search: word });
  },

  // The weapon sets swapped in the camp (HOR-5670, HOR-7599: weaponSwap.ts swapWeapons): never by W with the hand full,
  // nor to empty hands from a run or the stash (swapRefused, HOR-6025). A click on the I or II tab (`button`) swaps
  // with an item in her hand, and beside the stash to the empty set it fills (HOR-7428), as mid-run: HOR-8180, the
  // camp's stash refused it from HOR-7599 on.
  swapWeapons(save, { cls, from, button }) {
    if (save.cursor && !button) return no('busy');
    if (swapRefused(save, cls, from, !!button && fillsSet(save.cursor?.item, cls))) return no('rule');
    swapWeapons(save, cls);
    return done({ gear: gearChanged(save, cls, HERO) });
  },

  // A quest item used in the camp (HOR-1636, HOR-7599: cainRewards.ts useQuestItem): a Book of Skill's tree (`choice`
  // 1-3) or a Lam Esen's Tome's attribute, a potion, a scroll. Where it asks for its choice or refuses, the save is as
  // it was and the answer says why (`use`). The Codex and the Token have their own.
  useQuest(save, { cls, item: id, choice }) {
    const item = byId(reach(true).map((grid) => listOf(save, cls, grid)), id);
    if (!item) return no('gone');
    const kind = questItemKind(item);
    if (kind === 'codex' || kind === 'token' || kind === 'standard') return no('rule');
    const use = useQuestItem(save, cls, item, choice);
    return done({ use, ...(use.kind !== 'used' && { same: true as const }) });
  },

  // A Token of Absolution used in the camp (HOR-3213, HOR-7599: meta.ts absolve): her bank and saved run reset to be
  // re-drafted, Cain's Tomes and Books given back. Refused with no bank (`rule`), as the screen refuses it.
  useToken(save, { cls, item: id }) {
    const item = byId(reach(true).map((grid) => listOf(save, cls, grid)), id);
    if (!item) return no('gone');
    if (questItemKind(item) !== 'token') return no('rule');
    // The build she had is kept to restore at Akara's (HOR-7957), as her re-draft keeps it.
    const before = beforeRedraft(save, cls);
    const keeps = !pointsOver(save, cls) && !save.leaderboard?.edited;
    const use = absolve(save, cls, item);
    if (!use) return no('rule');
    if (use.kind === 'used') {
      if (before && keeps) keepBuild(save, cls, before);
      else dropKept(save, cls);
    }
    return done({ use, ...(use.kind !== 'used' && { same: true as const }) });
  },

  // A Horadric Codex read in the camp (HOR-2907, HOR-7599): one more Skill Modifier Point (skillModSave.ts addModPoint),
  // one book off a stack or the Codex gone from her inventory or a stash tab. Refused at the most points (`rule`), the
  // stack kept.
  readCodex(save, { cls, item: id }) {
    const bags = [save.inventoryByClass[cls], ...Object.values(save.stashTabs)];
    const item = byId(bags, id);
    if (!item) return no('gone');
    if (!isCodex(item)) return no('rule');
    if (!addModPoint(save, cls)) return no('rule');
    if (stackCount(item) > 1) {
      setCount(item, stackCount(item) - 1);
      return done({ item });
    }
    for (const bag of bags) if (bag && lift(bag, item)) break;
    return done();
  },

  // A Skill Modifier option put on a skill or taken off it in the camp (HOR-2907, HOR-7599: skillModSave.ts setSkillMod).
  setSkillMod(save, { cls, skill, option }) {
    return setSkillMod(save, cls, skill, option) ? done() : no('rule');
  },

  // Tyrael's wings worn or put away in the camp (HOR-3194, HOR-7599: quests.ts wearWings), once they're the save's.
  wearWings(save, { cls, on }) {
    if (!save.light?.wings) return no('rule');
    wearWings(save, cls, on);
    return done();
  },

  // The twelve stolen presents brought to the camp's Christmas tree (HOR-9089, quests.ts hornsOwed): Krampus's Horns
  // (items.ts makeKrampusHorns) rolled from the action's seed into the hero's inventory, once a save; then the twelve
  // more for Krampus's Mask (HOR-9177, quests.ts maskOwed, items.ts makeKrampusMask), then the twelve more again for
  // Krampus's Lash (HOR-9184, quests.ts lashOwed, items.ts makeKrampusLash) and for Krampus's Hide (HOR-9188, quests.ts
  // hideOwed, items.ts makeKrampusHide), each once a save, the first owed first.
  // Refused with none owed (`rule`), and with no room for it (`room`): owed still, the presents with the hero.
  christmasTree(save, { cls }) {
    const round = hornsOwed(save) ? 'horns' : maskOwed(save) ? 'mask' : lashOwed(save) ? 'lash' : hideOwed(save) ? 'hide' : null;
    if (!round) return no('rule');
    const item = { horns: makeKrampusHorns, mask: makeKrampusMask, lash: makeKrampusLash, hide: makeKrampusHide }[round]();
    const bag = (save.inventoryByClass[cls] ??= []);
    const cell = roomFor(bag, item, INVENTORY);
    if (!cell) return no('room');
    put(bag, item, cell);
    const given = { horns: { given: true }, mask: { maskGiven: true }, lash: { lashGiven: true }, hide: { hideGiven: true } }[round] as Pick<ChristmasRecord, 'given' | 'maskGiven' | 'lashGiven' | 'hideGiven'>;
    save.christmas = { ...save.christmas!, ...given };
    return done({ item });
  },

  // A present a day at the camp's Christmas tree (HOR-9090, christmasGift.ts): rolled from the action's seed into the
  // hero's inventory, Burning Essences into the count off the grid (HOR-8315, as the Forge's refunds), the day kept
  // (Save.christmasGift). Online by the server's stamp, refused outside the event or with the day's taken (`rule`), and
  // without room for the largest present, asked before the roll (`room`, christmasGift.ts GIFT_ROOM). Offline the camp
  // asks only while the event runs (Game.ts talkToTree), so the step holds just the day.
  christmasGift(save, body) {
    const stamp = (body as { stamp?: number }).stamp;
    const at = stamp ?? Date.now();
    if (stamp !== undefined && !christmasOn(utcDay(stamp))) return no('rule');
    if (!giftDue(save.christmasGift, at)) return no('rule');
    // Room for the largest present before the roll: refused after it, the next try (online, the server's next seed)
    // rolled again, and a bag with one cell free turned the skillers down for the rest.
    const bag = (save.inventoryByClass[body.cls] ??= []);
    if (!roomFor(bag, GIFT_ROOM, INVENTORY)) return no('room');
    const item = rollGift(body.cls);
    // A copy into the count: filling the stacks the hero holds empties the item it's given, and the banner says how many.
    if (intoCount(save, { ...item })) {
      save.christmasGift = giftDay(at);
      return done({ item });
    }
    put(bag, item, roomFor(bag, item, INVENTORY)!);
    save.christmasGift = giftDay(at);
    return done({ item });
  },

  // The letter to Diablo (HOR-9204, christmasLetter.ts): once a save, once Krampus's Hide is given (quests.ts letterOpen),
  // online inside the event by the server's stamp; offline the camp offers it only then (Game.ts talkToTree). Refused
  // past those (`rule`), and for a wish missing what it picks. Each wish as the game already makes it, every draw from
  // the action's seed: the essences into the save's counts, the keys into its own (as walked onto), the Stone of Jordan
  // or a skiller of the tree picked into the inventory, room asked before the roll (christmasGift.ts GIFT_ROOM), and a
  // temper on the item and line picked, the Forge's own try (forgeTry) with its draws chosen so it takes: refused where
  // the Forge's refuses (`forge:magic`, `forge:full`), the item left as the Forge could. Then `letter` kept, for good.
  christmasLetter(save, body) {
    const { cls, wish } = body;
    const stamp = (body as { stamp?: number }).stamp;
    if (stamp !== undefined && !christmasOn(utcDay(stamp))) return no('rule');
    if (!letterOpen(save)) return no('rule');
    const sent = () => {
      save.christmas = { ...save.christmas!, letter: wish };
    };
    if (wish === 'essences' || wish === 'craft') {
      const stacks = letterEssences(wish);
      for (const stack of stacks) intoCount(save, { ...stack });
      sent();
      return done({ item: stacks[0], count: stacks.length });
    }
    if (wish === 'keys') {
      for (const code of KEY_CODES) takePandemonium(save, pandemoniumItem(code, newId()));
      sent();
      return done();
    }
    if (wish === 'soj' || wish === 'skiller') {
      if (wish === 'skiller' && !body.page) return no('rule');
      const bag = (save.inventoryByClass[cls] ??= []);
      if (!roomFor(bag, GIFT_ROOM, INVENTORY)) return no('room');
      const item = wish === 'soj' ? letterSoj() : rollTreeSkiller(cls, body.page!);
      put(bag, item, roomFor(bag, item, INVENTORY)!);
      sent();
      return done({ item });
    }
    // The sure temper: as a Forge try (forge), on a save that has its god tiers marked.
    if (!(save.version >= GOD_TIER_VERSION)) return no('shut');
    if (!body.item || !body.line) return no('rule');
    const found = anvilItems(save, cls, body.item);
    if (!found.length) return no('gone');
    if (found.length > 1) throw new Ambiguous();
    const [{ item, place, owner }] = found;
    if (!forgeable(item)) return no('rule');
    const lines = itemTemperLines(item);
    const at = lines.findIndex((line) => line.key === body.line);
    if (at < 0) return no('rule');
    const { h: _h, ...state } = item.forge ?? {};
    // A take of 0 is under every temper's chance, and a pick in the middle of the line's share lands on it.
    const tried = forgeTry('temper', lines, state, { take: 0, pick: (at + 0.5) / lines.length, fate: 0 }, item.base, item.rarity, item.forgeLast, itemCapLines(item), itemCapLines(item, true));
    if ('refused' in tried) return no(`forge:${tried.refused}`);
    if (tried.outcome !== 'took' || tried.line !== body.line) return no('rule');
    takeForge(item, tried.forge);
    // Not the Forge's last try: its Undo takes back what the Forge landed, never Diablo's gift.
    delete item.forgeLast;
    sent();
    const gear = place === 'hero' ? gearChanged(save, cls, HERO) : place === 'merc' && owner ? gearChanged(save, cls, owner) : undefined;
    return done({ item, forge: { outcome: 'took', line: tried.line }, ...(gear && { gear }) });
  },

  // Akara's re-draft opened (HOR-7599, redraftSteps.ts openRedraft): its first hand from the action's seed; refused with
  // nothing to draft (`rule`). Hers open already, it's that one, as it stands: the same hand, the same Reroll, Skip and
  // Banish left, nothing drawn, so closing and opening again is never a free reroll (as the Forge's tries).
  redraftOpen(save, { cls, onRun, bound }, _gear, env) {
    const held = env.redrafts?.[cls];
    return held ? done({ redraft: held, same: true }) : drafted(openRedraft(save, cls, onRun, bound));
  },
  redraftPick(save, { cls, index }, _gear, env) {
    const open = env.redrafts?.[cls];
    return open ? drafted(redraftStep(save, open, { kind: 'pick', index })) : no('rule');
  },
  redraftBanish(save, { cls, index }, _gear, env) {
    const open = env.redrafts?.[cls];
    return open ? drafted(redraftStep(save, open, { kind: 'banish', index })) : no('rule');
  },
  redraftReroll(save, { cls }, _gear, env) {
    const open = env.redrafts?.[cls];
    return open ? drafted(redraftStep(save, open, { kind: 'reroll' })) : no('rule');
  },
  redraftSkip(save, { cls }, _gear, env) {
    const open = env.redrafts?.[cls];
    return open ? drafted(redraftStep(save, open, { kind: 'skip' })) : no('rule');
  },
  redraftDone(save, { cls }, _gear, env) {
    const open = env.redrafts?.[cls];
    return open ? drafted(redraftStep(save, open, { kind: 'done' })) : no('rule');
  },

  // Kashya hires a new `type` (hire.ts hire), the one of it kept before handing back his gear (meta.ts keepGear).
  hire(save, body) {
    const { cls, type, name } = body;
    // The Frost Grump only while the Christmas event runs (HOR-9101): online by the server's stamp; offline the game
    // offers him only then (Game.ts openHireList, christmasOpen).
    const stamp = (body as { stamp?: number }).stamp;
    if (!hireable(save, type, stamp === undefined || christmasOn(utcDay(stamp)))) return no('shut');
    const handed: { to?: 'inventory' | 'stash' | 'both' } = {};
    if (!hire(save, cls, type, name, (gear) => (handed.to = keepGear(save, cls, gear) ?? undefined))) return no('gold');
    return done(handed.to ? { kept: handed.to } : {});
  },

  // The one of `type` waiting with Kashya takes the field again, free (hire.ts takeBack).
  takeBack(save, { cls, type }) {
    return takeBack(save, cls, type) ? done() : no('rule');
  },

  // Kashya resurrects the fallen hireling at his camp level's price (hire.ts resurrect).
  resurrectMerc(save, { cls }) {
    const merc = activeMerc(save, cls);
    if (!merc) return no('gone');
    return resurrect(save, cls, nextMercLevel(save, cls, merc.type)) ? done() : no('gold');
  },

  // A hireling's pick (HOR-1682, mercView.ts withPick), chosen in the camp.
  mercPick(save, { cls, slot, pick }) {
    const merc = activeMerc(save, cls);
    if (!merc) return no('gone');
    const picks = withPick(merc.type, merc.record.picks as never, slot, pick as never);
    if (!picks) return no('rule');
    merc.record.picks = picks;
    return done();
  },

  // The LOOT FILTER's settings (HOR-1641): kept on the save while any line hides or sells.
  lootFilter(save, { filter }) {
    if (setAway(filter)) save.lootFilter = filter;
    else delete save.lootFilter;
    return done();
  },

  // The essences hero `cls`'s items are owed back (Item.forgeOwed: HOR-7782's trim of an item past its new cap, HOR-6743's
  // reset), paid into her inventory, then her stash, as they have room, the rest left owed (forgeAnvil.ts payOwed):
  // online's counterpart of the camp's sync offline, so the server's save pays each once. Refused with nothing paid.
  forgeRefund(save, { cls }) {
    const paid = payOwed(save, cls);
    return paid ? done({ count: paid }) : no('nothing');
  },

  // What she wears saved as gear set `index` (HOR-8608, gearSets.ts saveGearSet), read from the save; nothing on clears
  // it. Not with an item in her hand: it's off her and the set would miss it.
  saveGearSet(save, { cls, index }) {
    if (!(index >= 0 && index < GEAR_SETS)) return no('rule');
    if (save.cursor) return no('busy');
    return done({ gearSet: { saved: saveGearSet(save, cls, index) } });
  },

  // Gear set `index` put on (HOR-8608, gearSets.ts wearGearSet): each item from where it lies, what she wore put away.
  // Refused with none saved there (`nothing`), an item in her hand (`busy`), an id named twice (`ambiguous`) or no room
  // for what comes off (`tabRoom`: GUARDED puts the save back).
  wearGearSet(save, { cls, index }) {
    if (!(index >= 0 && index < GEAR_SETS)) return no('rule');
    if (save.cursor) return no('busy');
    const worn = wearGearSet(save, cls, index);
    if (worn === 'nothing' || worn === 'ambiguous' || worn === 'tabRoom') return no(worn);
    if (worn === 'same') return done({ same: true });
    const gear = [...gearChanged(save, cls, HERO), ...worn.from.map((other) => ({ cls: other, owner: HERO }))];
    return done({ gearSet: worn, ...((worn.moved || worn.off) && { gear }), ...(!worn.moved && !worn.off && { same: true as const }) });
  },

  // A try at Charsi's Forge (HOR-6256), online (HOR-7092): the anvil's item where it lies, its price, the try by the
  // Forge's own rules (leaderboard/forge.ts forgeTry, the ones the old leaderboard's service rolls offline) with every
  // draw from the action's seed, the server's online, then the essences spent and its new state on the item. A temper
  // and the Hellforge draw only once the rules take the try, so a refusal waits for no seed; Undo (HOR-7782) draws
  // nothing. The line a temper that took raised is kept on the item (Item.forgeLast), for Undo, and any other try made
  // drops it: the save is the record, the server's online, so Undo works from any device and once a temper.
  // Tools of the Trade opens (HOR-8111): a new craft for hero `cls`, the class's last record replaced, its seed drawn
  // from the action's own (the server's online), the hero's Magic Find as the hero stands. Refused till the hero has
  // cleared Terror 100, and while the last craft's item waits to be claimed (HOR-8618, craftSave.ts claimable: won, unclaimed): replaced, it
  // was lost, its essences with it, as every online "Again" did (the item is made only once the replay proves the run).
  craftOpen(save, body) {
    const { cls } = body;
    // The action's stamp (the server's, online), which reaches a step with its body.
    const stamp = (body as { stamp?: number }).stamp;
    if (!craftUnlocked(save, cls)) return no('craft:shut');
    if (claimable(cls, craftRecord(save, cls))) return no('craft:waiting');
    const seed = Math.floor(simRandom() * 4294967296) >>> 0;
    const totals = gearTotals(save.equippedByClass[cls] ?? {}, charmsOf(save, cls));
    // When it opened (online the server's stamp): a run that began since may claim it (ActionEnv.craftProven).
    // Not won till The Smith falls (HOR-8624, craftSave.ts craftWonBy): a run that ends any other way loses the item.
    // Dealt from this build's craft lines for good (HOR-9424, CraftRecord.edition), whatever lines a later build adds.
    (save.crafts ??= {})[cls] = { seed, magicFind: Math.max(0, Math.round(totals.magicFind)), steps: [], won: false, ...(stamp !== undefined && { at: stamp }), edition: CRAFT_EDITION };
    return done();
  },

  // A step of hero `cls`'s craft (HOR-8111): a pick, a reroll (a Charged Essence of Hatred from her inventory), a raise
  // (1, 2 or 3 Festering Essences of Destruction by the card's tier) or the leave, as craft.ts deals it from the
  // craft's seed. Nothing is drawn from the action's seed: the cards are the craft's.
  craftStep(save, { cls, step }) {
    const record = craftRecord(save, cls);
    if (!record || record.claimed) return no('craft:none');
    const state = craftOf(cls, record);
    if (!state) return no('craft:none');
    const before = { ...state.spent };
    const why = craftStep(state, step, craftEssences(save, cls));
    if (why) return no(`craft:${why}`);
    // What the step cost (craft.ts CRAFT_COSTS: a raise 1, 2 or 3 by the card's tier), from her inventory.
    if (state.spent.hatred > before.hatred) spendCraftEssence(save, cls, HATRED_ESSENCE, state.spent.hatred - before.hatred);
    if (state.spent.destruction > before.destruction) spendCraftEssence(save, cls, DESTRUCTION_ESSENCE, state.spent.destruction - before.destruction);
    record.steps.push(step);
    return done();
  },

  // The crafted item (HOR-8111): made from hero `cls`'s craft record alone, once its picks are taken or it was left, and
  // its run won (HOR-8624, CraftRecord.won: The Smith fallen), online once a run proven by its replay played it to his
  // fall (env.craftProven), the proof enough there. Into the hero's inventory, else the stash's first tab with room. Never
  // twice.
  craftClaim(save, { cls }, _gear, env) {
    const record = craftRecord(save, cls);
    if (!record) return no('craft:none');
    if (record.claimed) return no('craft:claimed');
    if (!craftFinished(cls, record)) return no('craft:none');
    // Online a refused run's item says so (`craft:refused`), and the page marks it (craftRefused). A record marked so is
    // tried again (claimable leaves it out): a refusal re-asked and proven since gives the item still.
    if (env.craftProven) {
      if (!env.craftProven(cls, record)) return no(env.craftRefused?.(cls, record) ? 'craft:refused' : 'craft:unproven');
    } else if (record.won === false) return no('craft:none');
    const state = craftOf(cls, record)!;
    // As its craft was dealt (HOR-9141, CraftState.before): one opened before 20261205.1 makes that time's item.
    const item = craftedItem(state.picks[0].line, cls, craftRecipe(state), newId(), CRAFT_PRICE_LEVEL, !!state.before);
    if (!item) return no('craft:none');
    const inventory = gridItems(save, cls, 'inventory');
    if (!stow(inventory, [item], INVENTORY)) {
      const tab = STASH_TABS.find((t) => stashTabAccepts(t, item) && stow(gridItems(save, cls, t), [item], STASH));
      if (!tab) return no('room');
    }
    record.claimed = item.id;
    return done({ item });
  },

  // The item of hero `cls`'s craft refused with its run (HOR-8618's follow-up): online, once the run that won it was
  // refused by its replay (a false refusal happens: HOR-8421), the record waits no more (CraftRecord.refused), so a new
  // craft may replace it; held waiting, the class could never craft again. The page asks it once Charsi's Collect was
  // answered `craft:refused`; the server takes it only so (env.craftRefused), so the two saves agree.
  craftRefused(save, { cls }, _gear, env) {
    const record = craftRecord(save, cls);
    if (!record || !claimable(cls, record)) return no('craft:none');
    if (env.craftRefused && !env.craftRefused(cls, record)) return no('craft:unproven');
    record.refused = true;
    return done();
  },

  forge(save, { cls, item: id, act }) {
    // Not on a save below GOD_TIER_VERSION (HOR-9015): online the server skips the migration that marks its god tiers
    // while a run is open, after a failed upgrade or without the item tables (account.ts), and an unmarked god tier made
    // at a cap HOR-9024 raised reads as a brick, its Hellforge open again. Marking it here can't be done: a brick
    // tempered to the new cap passes the old one. Offline the save is always brought up first (loadSave).
    if (!(save.version >= GOD_TIER_VERSION)) return no('shut');
    const found = anvilItems(save, cls, id);
    if (!found.length) return no('gone');
    if (found.length > 1) throw new Ambiguous();
    const [{ item, place, owner }] = found;
    if (!forgeable(item)) return no('rule');
    const cost = forgePrice(item, act);
    if (cost === null) return no('forge:no_upgrade');
    if (essencesOf(save, cls) < cost) return no('essence');
    // The old service's head (`h`) means nothing to the server's save, which is its own record: none kept.
    const { h: _h, ...state } = item.forge ?? {};
    const draws = {
      get take() {
        return simRandom();
      },
      get pick() {
        return simRandom();
      },
      get fate() {
        return simRandom();
      },
    };
    // Its cap by the lines it counts (itemCapLines: a crafted item's socket line and Cannot Be Frozen too, HOR-9024).
    const tried = forgeTry(act, itemTemperLines(item), state, draws, item.base, item.rarity, item.forgeLast, itemCapLines(item), itemCapLines(item, true));
    if ('refused' in tried) return no(`forge:${tried.refused}`);
    spendEssences(save, cls, cost);
    takeForge(item, tried.forge);
    if (tried.outcome === 'took') item.forgeLast = tried.line;
    else delete item.forgeLast;
    const gear = place === 'hero' ? gearChanged(save, cls, HERO) : place === 'merc' && owner ? gearChanged(save, cls, owner) : undefined;
    return done({ item, forge: { outcome: tried.outcome, ...('line' in tried && { line: tried.line }) }, ...(gear && { gear }) });
  },
};

