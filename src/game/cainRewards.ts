// Cain's rewards given and used (HOR-1636, Cain part 5; docs/design/2026-10-21-cain-challenges.md §4-§6): his handover
// of the quest items (questItems.ts) by the inventory's own fit, their use, and the gifts they leave the class.
//
// - The handover (handOver): every owed reward ('o') that fits goes into the hero's inventory and is marked given ('g');
//   one that doesn't waits with Cain, its quest still owed. Part 3's talk calls it (Game.cainHandOver).
// - Their use (useQuestItem): right-click, or a finger's hold. Using one marks its quest used ('u', or a Book's tree, a
//   Tome's attribute), so a copy of it, its quest not at 'g', does nothing; every refusal has its line (REFUSALS,
//   HOR-2578), and a copy's box says so too (copyLine).
// - The gifts (quests.ts cainGifts, sized by QUEST_GIFTS) are the class's: applyGifts puts them on where the hero is
//   made, beside Charsi's ranks (Game.makePlayer), never in the build.
import type { ClassName } from './classes/kit.ts';
import { keyNote } from './keys.ts';
import { INVENTORY, lift, put, roomFor } from './itemGrid.ts';
import { applyAttributePoints, type Item } from './items.ts';
import { LIFE_SCALE, lifePerVitality } from './life.ts';
import type { Save } from './meta.ts';
import { isBound, QUEST_ITEMS, questItem, questItemKind } from './questItems.ts';
import { QUEST_IDS, questDef, TOME_ATTRIBUTES, type CainGifts, type QuestId, type QuestMark } from './quests.ts';
import type { Element, Player } from './types.ts';
import type { Attribute } from './upgrades.ts';

// ——— The handover ———

/** `cls`'s marks, made if missing; null while Cain is in Tristram. */
function marksOf(save: Save, cls: ClassName): Partial<Record<QuestId, QuestMark>> | null {
  if (!save.cain) return null;
  const quests = (save.cain.quests ??= {});
  return (quests[cls] ??= {});
}

/** The quests whose rewards Cain holds for `cls` ("Return to Deckard Cain for your reward."), Akara's ring aside. */
export function owedRewards(save: Save, cls: ClassName): QuestId[] {
  const marks = save.cain?.quests?.[cls];
  return marks ? QUEST_IDS.filter((id) => marks[id] === 'o' && questDef(id).reward !== 'ring') : [];
}

/** What a handover gave, and which quests' rewards still wait with Cain for want of room. */
export interface Handover {
  given: Item[];
  waiting: QuestId[];
}

/**
 * Cain hands `cls` every reward he holds for her (owedRewards) that fits her inventory by its own fit, each marked given
 * ('g'); one that doesn't fit waits with him, its quest still owed. The caller writes the save and, with any waiting,
 * has her say D2R's "I can't carry anymore." (Game.cainHandOver).
 */
export function handOver(save: Save, cls: ClassName): Handover {
  const handover: Handover = { given: [], waiting: [] };
  const owed = owedRewards(save, cls);
  const marks = marksOf(save, cls);
  if (!marks || !owed.length) return handover;
  const bag = (save.inventoryByClass[cls] ??= []);
  for (const id of owed) {
    const item = questItem(id);
    const cell = roomFor(bag, item, INVENTORY);
    if (!cell) {
      handover.waiting.push(id);
      continue;
    }
    put(bag, item, cell);
    marks[id] = 'g';
    handover.given.push(item);
  }
  return handover;
}

// ——— Their use ———

/** The trees a Book of Skill of `cls`'s has been read for (1-3): each tree takes one Book. */
export function booksRead(save: Save, cls: ClassName): number[] {
  const marks = save.cain?.quests?.[cls] ?? {};
  return QUEST_IDS.flatMap((id) => {
    const mark = marks[id];
    return questDef(id).reward === 'book' && (mark === '1' || mark === '2' || mark === '3') ? [Number(mark)] : [];
  });
}

const ATTRIBUTE_MARKS: Record<Attribute, QuestMark> = { strength: 's', dexterity: 'd', vitality: 'v', energy: 'e' };

/**
 * What using a quest item asks or did:
 * - `used`: its gift is the class's (and a Token's handover, the Books and Tomes back to read again);
 * - `tree`: a Book waits for its tree (D2's skill tree panel), `taken` the trees other Books have;
 * - `attribute`: a Tome waits for its attribute (the character screen's "+");
 * - `copy`: its quest isn't at given ('g'), so it does nothing: `had` its gift already the class's (a copy of one used),
 *   else one Cain never gave her (still owed, or never earned);
 * - `search`: the Scroll of Inifuss or the Key to the Cairn Stones, which go to Akara and the stones (cainSearch.ts);
 * - `charsi`: the Horadric Malus, which only Charsi takes;
 * - `taken`: a Book read for a tree another Book has.
 */
export type QuestUse =
  | { kind: 'used'; handover?: Handover }
  | { kind: 'tree'; taken: number[] }
  | { kind: 'attribute' }
  | { kind: 'copy'; had: boolean }
  | { kind: 'search' }
  | { kind: 'charsi' }
  | { kind: 'taken' };

/**
 * Why a quest item isn't used, in a line under the character screen (HOR-2578): a refusal with no words read as a broken
 * item. `place`: a Book or Tome used where it can't be read, its tree or its "+" not on screen (Game.ts readsHere).
 */
export const REFUSALS = {
  had: 'Its gift is already yours, so it does nothing',
  none: "Cain didn't give you this one, so it does nothing",
  taken: "You've read a Book for that tree",
  // The character screen's key on Options' KEYBOARD (HOR-5672).
  get place() {
    return `Open the character screen${keyNote('character')} in a run or the camp to read it`;
  },
  placeTouch: 'Tap Character in a run or the camp to read it',
  // A Token of Absolution's re-draft (HOR-3213): from her own screen, and once she has a bank to re-draft.
  get token() {
    return `Open the character screen${keyNote('character')} in a run or the camp to use it`;
  },
  tokenTouch: 'Tap Character in a run or the camp to use it',
  tokenBank: 'Use it after your first Baal kill',
  tokenOwn: "Use it in your hero's own run or in the camp",
} as const;

/**
 * The line for a use refused (useQuestItem), or null for one that goes on: used, or waiting on its tree or attribute.
 * The Search for Cain's items say their step of it, the Quest Log's (Game.ts, questLog.ts SEARCH_LINES).
 */
export function refusalLine(use: QuestUse): string | null {
  switch (use.kind) {
    case 'copy':
      return use.had ? REFUSALS.had : REFUSALS.none;
    case 'charsi':
      return QUEST_ITEMS.malus.lines[0];
    case 'taken':
      return REFUSALS.taken;
    default:
      return null;
  }
}

/** Whether `item`'s quest is `cls`'s at given ('g'), so it's hers to use; else a copy, `had` if its gift is hers already. */
function copyOf(save: Save, cls: ClassName, item: Item): { had: boolean } | null {
  const kind = questItemKind(item);
  const id = item.quest;
  const mark = id ? save.cain?.quests?.[cls]?.[id] : undefined;
  if (id && mark === 'g' && questDef(id).reward === kind) return null;
  return { had: !!mark && mark !== 'o' && mark !== 'g' };
}

/**
 * A copy's own box says it does nothing, and why (HOR-2578), in D2's red: null for one that's `cls`'s to use, and for
 * the Search for Cain's items and the unbound ones, the Horadric Codex and the Standard of Heroes (HOR-6135), which
 * carry no quest.
 */
export function copyLine(save: Save, cls: ClassName, item: Item): string | null {
  const kind = questItemKind(item);
  if (!kind || kind === 'inifuss' || kind === 'key' || QUEST_ITEMS[kind].unbound) return null;
  const copy = copyOf(save, cls, item);
  return copy && (copy.had ? REFUSALS.had : REFUSALS.none);
}

/**
 * Whether `item` is a spent copy of `cls`'s (HOR-2982): a quest item whose gift is hers already, so it does nothing.
 * It's let go of as any item is, dropped, sold or discarded, where a quest item Cain gave her is kept from loss: a gift
 * is marked on her quests, never on the item, so letting a copy go gives nothing back and takes nothing away. Not the
 * Search for Cain's items nor the Codex, which carry no quest.
 */
export function spentCopy(save: Save, cls: ClassName, item: Item): boolean {
  const kind = questItemKind(item);
  if (!kind || kind === 'inifuss' || kind === 'key' || kind === 'codex') return false;
  return !!copyOf(save, cls, item)?.had;
}

/** Whether `item` stays with `cls` (questItems.ts isBound): it never drops and Charsi won't buy it; but a spent copy. */
export const heldBound = (save: Save, cls: ClassName, item: Item) => isBound(item) && !spentCopy(save, cls, item);

/** Takes `item` off whichever of `cls`'s grids holds it, her inventory or her personal tab. */
function liftOff(save: Save, cls: ClassName, item: Item) {
  if (!lift(save.inventoryByClass[cls] ?? [], item)) lift(save.stashTabs[cls] ?? [], item);
}

/**
 * `cls` uses quest item `item` (right-click, or a finger's hold), `choice` a Book's tree (1-3) or a Tome's attribute
 * once picked. Its quest must be `cls`'s and at given ('g'), else it's a copy and does nothing. Used, it's gone, and its
 * quest is marked: 'u', a Book's tree or a Tome's attribute. A Token of Absolution gives the class's read Books and
 * Tomes back to Cain to hand over again (returnChoices), at once where there's room, so they're chosen again; the
 * re-draft of her build it is (HOR-3213) is the caller's, where she stands (meta.ts absolve, absolveInRun).
 */
export function useQuestItem(save: Save, cls: ClassName, item: Item, choice?: number | Attribute): QuestUse {
  const kind = questItemKind(item);
  if (kind === 'inifuss' || kind === 'key') return { kind: 'search' };
  const marks = marksOf(save, cls);
  const id = item.quest;
  const copy = copyOf(save, cls, item);
  if (!kind || !id || !marks || copy) return { kind: 'copy', had: !!copy?.had };
  switch (kind) {
    case 'malus':
      return { kind: 'charsi' };
    case 'book': {
      const taken = booksRead(save, cls);
      if (typeof choice !== 'number') return { kind: 'tree', taken };
      if (!(choice === 1 || choice === 2 || choice === 3)) return { kind: 'tree', taken };
      if (taken.includes(choice)) return { kind: 'taken' };
      marks[id] = String(choice) as QuestMark;
      break;
    }
    case 'tome':
      if (typeof choice !== 'string' || !(choice in ATTRIBUTE_MARKS)) return { kind: 'attribute' };
      marks[id] = ATTRIBUTE_MARKS[choice];
      break;
    case 'token': {
      marks[id] = 'u';
      liftOff(save, cls, item);
      returnChoices(save, cls);
      return { kind: 'used', handover: handOver(save, cls) };
    }
    default:
      marks[id] = 'u';
  }
  liftOff(save, cls, item);
  return { kind: 'used' };
}

/**
 * Cain's gifts that were a choice go back to him for `cls` to choose again (HOR-3213), as a re-draft gives back her
 * picks: each Lam Esen's Tome read for an attribute and each Book of Skill read for a tree is owed ('o') again, for him
 * to hand over (handOver), so it's read again. A Tome or Book given and not yet read ('g') stays in her bag as it is, and
 * one still owed stays owed. The fixed gifts (the Potion's life, the Scroll's resistances, the Horadric Scroll's skills)
 * and every other mark stay: no choice was made in them. Akara's re-draft calls it (meta.ts resetHero), and a Token of
 * Absolution (useQuestItem); her stats-only reset with `rewards` the Tomes alone (meta.ts resetHeroStats, HOR-8314),
 * her Books' trees kept. How many went back.
 */
export function returnChoices(save: Save, cls: ClassName, rewards: readonly ('book' | 'tome')[] = ['book', 'tome']): number {
  const marks = save.cain?.quests?.[cls];
  if (!marks) return 0;
  let back = 0;
  for (const id of QUEST_IDS) {
    const reward = questDef(id).reward;
    const mark = marks[id];
    if (!(rewards as readonly string[]).includes(reward) || !mark || mark === 'o' || mark === 'g') continue;
    marks[id] = 'o';
    back++;
  }
  return back;
}

/** The Lam Esen's Tomes `cls` has read for an attribute (HOR-8314): what Akara's stats-only reset gives back to read again. */
export function tomesRead(save: Save, cls: ClassName): number {
  const marks = save.cain?.quests?.[cls];
  return marks ? QUEST_IDS.filter((id) => questDef(id).reward === 'tome' && (marks[id] ?? '') in TOME_ATTRIBUTES).length : 0;
}

/**
 * A Hardcore hero of `cls` has died (HOR-3537, meta.ts buryHero): every reward Cain gave her ('g') that she carried
 * unread, and so died with her, goes back to owed ('o'), for him to hand the class's next hero (handOver): no gift of
 * his table is ever lost. One whose item still lies in `kept` (what survives her: the stash's tabs, her personal tab
 * among them) stays given there, to be used from it. Akara's ring is gear once given, and dies as gear does. Which
 * quests went back.
 */
export function giftsBack(save: Save, cls: ClassName, kept: readonly Item[]): QuestId[] {
  const marks = save.cain?.quests?.[cls];
  if (!marks) return [];
  const back: QuestId[] = [];
  for (const id of QUEST_IDS) {
    const reward = questDef(id).reward;
    if (marks[id] !== 'g' || reward === 'ring') continue;
    if (kept.some((item) => item.quest === id && questItemKind(item) === reward)) continue;
    marks[id] = 'o';
    back.push(id);
  }
  return back;
}

/**
 * Charsi takes a Horadric Malus from `cls`'s inventory as one Imbue's price (meta.ts imbueOn): its quest is marked
 * used. False with none she can take (none, or only copies).
 */
export function takeMalus(save: Save, cls: ClassName, take = true): boolean {
  const marks = save.cain?.quests?.[cls];
  const malus = (save.inventoryByClass[cls] ?? []).find((item) => questItemKind(item) === 'malus' && item.quest && marks?.[item.quest] === 'g');
  if (!malus || !marks) return false;
  if (!take) return true;
  marks[malus.quest!] = 'u';
  lift(save.inventoryByClass[cls]!, malus);
  return true;
}

// ——— The gifts ———

const RESISTANCES: Element[] = ['fire', 'cold', 'lightning', 'poison'];

/**
 * Puts `gifts` on the hero (`sign` 1) or takes them off (-1), outside the build: the Potion's D2 life on LIFE_SCALE as
 * base life, as the shared Vitality passive adds its own; the Scroll's four resistances, which combat.ts caps at 75 as
 * it caps gear's; the Books' trees and the Horadric Scroll's +all skills, as gear's +skills; and the Tomes' attributes
 * as gear's (items.ts applyAttributePoints, and Dexterity on her Dexterity for block), Vitality as D2's: its class's
 * life a point, base life too.
 */
export function applyGifts(p: Player, gifts: CainGifts, sign: 1 | -1) {
  p.maxLife += sign * (gifts.life * LIFE_SCALE + gifts.attributes.vitality * lifePerVitality(p.cls));
  if (gifts.resist) {
    const resist = (p.resist ??= {});
    for (const element of RESISTANCES) resist[element] = (resist[element] ?? 0) + sign * gifts.resist;
  }
  p.allSkills += sign * gifts.allSkills;
  gifts.trees.forEach((n, i) => (p.treeSkills[i] += sign * n));
  // Only with some: a hero with no Tome read is made as before, to her fields.
  const { strength, dexterity, energy } = gifts.attributes;
  if (strength || dexterity || energy) applyAttributePoints(p, gifts.attributes, sign);
  // Her Dexterity itself too, which her shield's block weighs (combat.ts blockChance), as gear's (HOR-3901).
  if (dexterity) p.dexterity = (p.dexterity ?? 0) + sign * dexterity;
}
