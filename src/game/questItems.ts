// Cain's rewards as D2's quest items (HOR-1636, Cain part 5; docs/design/2026-10-21-cain-challenges.md §4, §5): the
// items a quest pays, as items.ts makes, sizes, describes and reads them. cainRewards.ts hands them over and uses them.
//
// - An Item of type `quest`, `base` its misc.txt or weapons.txt code, `quest` the quest that paid it. D2's own box text
//   where D2 has one, ours in D2's words where it hasn't, the name in gold and the paying quest in grey.
// - Bound to the hero: they lie in her inventory or her personal stash tab only (boundGrid), Charsi won't buy them, and
//   they never drop. Save the Horadric Codex (HOR-2581): a skill modifier point, any hero's (isBound). It drops from
//   monsters, Charsi buys it as a unique, and the hero drops it in a run or lets go of it between runs, gone (HOR-2939):
//   a hero with every point read kept finding 2×2 books she couldn't use or get rid of. And the Standard of Heroes
//   (HOR-6135), Uber Tristram's trophy, unbound as the Codex is: D2's is a token of the fight with no use, and sells.
// This module imports no grid: items.ts loads it, and itemGrid.ts reads items.ts's sizes as it loads.
import type { StashTab } from './itemGrid.ts';
import { TOUCH } from './config.ts';
import { keyNote } from './keys.ts';
import { newId, STACK_MOST, type Item, type ItemLine } from './items.ts';
import { isQuestId, questDef, type QuestId, type QuestReward } from './quests.ts';

/**
 * The rewards that are quest items, all but Akara's ring, which is ordinary gear; and the Search for Cain's own two
 * (HOR-1634, cainSearch.ts), which pay nothing and carry no quest: the Scroll of Inifuss and the Key to the Cairn Stones.
 */
export type QuestItemKind = Exclude<QuestReward, 'ring'> | SearchItemKind | 'codex' | 'standard' | PandemoniumKind;
/**
 * The Pandemonium Event's keys and organs (HOR-6157, pandemonium.ts): they lie on the floor as quest items, but are
 * walked onto into the save's counts, never a grid.
 */
export type PandemoniumKind = 'terrorKey' | 'hateKey' | 'destructionKey' | 'brain' | 'horn' | 'eye';
/** The Search for Cain's items (cainSearch.ts): the Scroll from the Tree of Inifuss, and the Key Akara makes of it. */
export type SearchItemKind = 'inifuss' | 'key';

interface QuestItemDef {
  /** misc.txt's code (the Malus weapons.txt's). */
  code: string;
  name: string;
  /** Its cells in the inventory: misc.txt's invwidth and invheight. */
  size: [number, number];
  /** Its key in items.json's `quest` (HOR-1632's extraction). */
  art: string;
  /** Its box's lines: D2's own where D2 has them (the Potion, the Book, the Token), D2's words where it hasn't. */
  lines: string[];
  /** Any hero's, not bound to the one who found it: the shared stash takes it, it drops, and Charsi buys it (the Codex). */
  unbound?: true;
}

export const QUEST_ITEMS: Record<QuestItemKind, QuestItemDef> = {
  book: { code: 'ass', name: 'Book of Skill', size: [2, 2], art: 'bookOfSkill', lines: ['+1 to all skills of one tree of your choice', 'Right Click, then click the tree’s tab twice'] },
  tome: { code: 'bbb', name: "Lam Esen's Tome", size: [2, 2], art: 'lamEsensTome', lines: ['+5 to an Attribute of your choice', 'Right Click to Read'] },
  potion: { code: 'xyz', name: 'Potion of Life', size: [1, 1], art: 'potionOfLife', lines: ['Right Click to permanently add 20 to Life'] },
  scroll: { code: 'tr2', name: 'Scroll of Resistance', size: [2, 2], art: 'scrollOfResistance', lines: ['All Resistances +10', 'Right Click to Cast'] },
  // A free full re-draft, as Akara's, wherever she stands (HOR-3213): D2's line, and ours for what it gives back here.
  token: { code: 'toa', name: 'Token of Absolution', size: [1, 1], art: 'tokenOfAbsolution', lines: ['A free re-draft, Tomes and Books too, in a run or the camp', 'Right-click to reset Stat/Skill Points'] },
  // Where it goes and what it buys (HOR-2411): read as a hand-in, players brought it to her and "nothing happened".
  malus: { code: 'hdm', name: 'Horadric Malus', size: [1, 2], art: 'horadricMalus', lines: ["Charsi's Imbue is free while you carry it"] },
  horadric: { code: 'tr1', name: 'Horadric Scroll', size: [2, 2], art: 'horadricScroll', lines: ['+1 to All Skills', 'Right Click to Read'] },
  // D2's boxes for these two are their names alone.
  inifuss: { code: 'bks', name: 'Scroll of Inifuss', size: [2, 2], art: 'scrollOfInifuss', lines: [] },
  key: { code: 'bkd', name: 'Key to the Cairn Stones', size: [2, 2], art: 'keyToTheCairnStones', lines: [] },
  // A skill modifier point (HOR-2581, skillModSave.ts): no D2 item, drawn as the Book of Skill in its own tint.
  codex: { code: 'hcx', name: 'Horadric Codex', size: [2, 2], art: 'bookOfSkill', lines: ['+1 Skill Modifier Point', 'Spend it in the skill tree (T)', 'Right Click to Read'], unbound: true },
  // HOR-6135: misc.txt's Standard (std), D2's string table's Standard of Heroes; D2's box is its name alone.
  standard: { code: 'std', name: 'Standard of Heroes', size: [1, 1], art: 'standardOfHeroes', lines: [], unbound: true },
  // HOR-6157: D2's three keys (one art, misc.txt invmph) and three organs, as D2's string table names them.
  terrorKey: { code: 'pk1', name: 'Key of Terror', size: [1, 2], art: 'keyOfTerror', lines: [], unbound: true },
  hateKey: { code: 'pk2', name: 'Key of Hate', size: [1, 2], art: 'keyOfHate', lines: [], unbound: true },
  destructionKey: { code: 'pk3', name: 'Key of Destruction', size: [1, 2], art: 'keyOfDestruction', lines: [], unbound: true },
  brain: { code: 'mbr', name: "Mephisto's Brain", size: [1, 1], art: 'mephistosBrain', lines: [], unbound: true },
  horn: { code: 'dhn', name: "Diablo's Horn", size: [1, 1], art: 'diablosHorn', lines: [], unbound: true },
  eye: { code: 'bey', name: "Baal's Eye", size: [1, 1], art: 'baalsEye', lines: [], unbound: true },
};

const KINDS = Object.keys(QUEST_ITEMS) as QuestItemKind[];
const KIND_BY_CODE = new Map(KINDS.map((kind) => [QUEST_ITEMS[kind].code, kind]));

/** Whether `item` is a quest item. */
export const isQuestItem = (item: Pick<Item, 'type'>) => item.type === 'quest';

/** The kind of quest item `item` is, by its code, or null for any other item. */
export const questItemKind = (item: Pick<Item, 'type' | 'base'>): QuestItemKind | null => (isQuestItem(item) ? (KIND_BY_CODE.get(item.base) ?? null) : null);

/** A new item of quest `id`'s reward, in D2's quest-item gold. Akara's ring is no quest item. */
export function questItem(id: QuestId): Item {
  const kind = questDef(id).reward;
  if (kind === 'ring') throw new Error(`${id} pays Akara's ring, no quest item`);
  const def = QUEST_ITEMS[kind];
  return { id: newId(), base: def.code, type: 'quest', rarity: 'unique', name: def.name, level: 0, mods: [], quest: id };
}

/** A new Scroll of Inifuss or Key to the Cairn Stones (HOR-1634): a quest item of no quest, bound to the hero as the rest. */
export function searchItem(kind: SearchItemKind): Item {
  const def = QUEST_ITEMS[kind];
  return { id: newId(), base: def.code, type: 'quest', rarity: 'unique', name: def.name, level: 0, mods: [] };
}

/** A new Horadric Codex (HOR-2581): a skill modifier point, read by any hero. */
export function codexItem(): Item {
  const def = QUEST_ITEMS.codex;
  return { id: newId(), base: def.code, type: 'quest', rarity: 'unique', name: def.name, level: 0, mods: [] };
}

/** A new Standard of Heroes (HOR-6135): Uber Tristram's trophy, any hero's, which Charsi buys as a unique. */
export function standardItem(): Item {
  const def = QUEST_ITEMS.standard;
  return { id: newId(), base: def.code, type: 'quest', rarity: 'unique', name: def.name, level: 0, mods: [] };
}

/** Whether `item` is a Horadric Codex. */
export const isCodex = (item: Pick<Item, 'type' | 'base'>) => questItemKind(item) === 'codex';

/** Whether `item` is bound to the hero who has it (boundGrid): a quest item, but the Codex. Charsi buys none, and none drops. */
export const isBound = (item: Pick<Item, 'type' | 'base'>) => {
  const kind = questItemKind(item);
  return !!kind && !QUEST_ITEMS[kind].unbound;
};

/** A quest item's cells (items.ts itemSize). */
export const questItemSize = (item: Pick<Item, 'type' | 'base'>): [number, number] => {
  const kind = questItemKind(item);
  return kind ? QUEST_ITEMS[kind].size : [1, 1];
};

/** Its art's key in items.json's `quest` (itemArt.ts), or null. */
export const questItemArt = (item: Pick<Item, 'type' | 'base'>) => {
  const kind = questItemKind(item);
  return kind ? QUEST_ITEMS[kind].art : null;
};

/**
 * A box's lines on a touch screen, where a hold does what a right click does (character.ts): phone players read "Right
 * Click" and never found the hold (HOR-2426).
 */
const TOUCH_LINES: Record<string, string> = {
  'Right Click, then click the tree’s tab twice': 'Hold, then tap the tree’s tab twice',
  'Right Click to Read': 'Hold to Read',
  'Right Click to permanently add 20 to Life': 'Hold to permanently add 20 to Life',
  'Right Click to Cast': 'Hold to Cast',
  'Right-click to reset Stat/Skill Points': 'Hold to reset Stat/Skill Points',
  // A phone has no T: its skill tree opens from a skill button (HOR-2581).
  'Spend it in the skill tree (T)': 'Tap a skill button to spend it in the skill tree',
};

/** A box line that names a key, with the key on Options' KEYBOARD (HOR-5672): the Codex's T is SKILL TREE's. */
const keyed = (text: string) => (text === 'Spend it in the skill tree (T)' ? `Spend it in the skill tree${keyNote('skills')}` : text);

/**
 * A quest item's box (items.ts describeItem): its lines, then the quest that paid it in grey. No price: no vendor buys it.
 * `touch` says "Hold" where a mouse's says "Right Click".
 */
export function describeQuestItem(item: Item, touch = TOUCH): { name: string; base: string | null; lines: ItemLine[]; price: number } {
  const kind = questItemKind(item);
  const lines: ItemLine[] = (kind ? QUEST_ITEMS[kind].lines : []).map((text) => ({ text: (touch && TOUCH_LINES[text]) || keyed(text), implicit: true, unusable: false }));
  if (item.quest) lines.push({ text: questDef(item.quest).name, implicit: true, unusable: false, inert: true });
  return { name: item.name, base: null, lines, price: 0 };
}

const ITEM_ID = /^[\w-]{1,32}$/;

/**
 * A quest item from outside the game (a stored save, a code) as the game makes it, or null: a known code with its own
 * name, and a known quest whose reward it is (or none). Its cell is kept by the caller (items.ts readItem).
 */
export function readQuestItem(value: Record<string, unknown>): Item | null {
  const { id, base, type, rarity, name, level, mods, stats, defense, quest, count } = value;
  const kind = typeof base === 'string' ? KIND_BY_CODE.get(base) : undefined;
  if (!kind || type !== 'quest' || rarity !== 'unique' || name !== QUEST_ITEMS[kind].name) return null;
  if (typeof id !== 'string' || !ITEM_ID.test(id) || level !== 0 || !Array.isArray(mods) || mods.length || stats !== undefined || defense !== undefined) return null;
  if (quest !== undefined && !(isQuestId(quest) && questDef(quest).reward === kind)) return null;
  const item: Item = { id, base: QUEST_ITEMS[kind].code, type: 'quest', rarity: 'unique', name: QUEST_ITEMS[kind].name, level: 0, mods: [] };
  if (quest !== undefined) item.quest = quest;
  if (kind === 'codex' && Number.isInteger(count) && (count as number) > 1) item.count = Math.min(count as number, STACK_MOST);
  return item;
}

// ——— Bound to the hero ———

/** Whether a quest item may lie on grid `grid`: the hero's inventory or her personal stash tab, as D2R's shared stash refuses quest items. */
export const boundGrid = (grid: 'inventory' | StashTab) => grid === 'inventory' || grid === 'personal';
