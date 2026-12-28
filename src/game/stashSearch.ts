// The stash's search (HOR-3188, Discord's request to search every stash): what's typed in the box under the
// stash's grid finds the items whose name, base or any line of their box (items.ts describeItem) has every word of it,
// in English or in the game's language as the box reads. So "life stolen", "+3 to", "fire resist" or "Shako" all
// work, and it does what a filter by property would. On the open tab a match keeps its colour and the rest dim; a tab
// with a match has a mark on its button (character.ts), the Uniques tab's too when a kept unique matches (HOR-5756).
// Neither D2 nor D2R has it: the Uniques tab's search (HOR-846) is its model. Kept only while the stash is open.
import { describeItem, type Item, type ItemRarity, type Wearer } from './items.ts';
import type { ClassName } from './classes/kit.ts';
import type { Placement, StashPage, StashTab } from './itemGrid.ts';
import { tr, trItem } from './lang/index.ts';

/** The words of a search, lower case: each must be found. None for a box left empty. */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Each rarity's words (HOR-3896, HOR-4216): "unique", "set", "runeword", "rare" or "magic" finds the items of that
 * rarity, in English and in D2R's Korean. D2's box says a rarity by its colour alone, so no line of it has the word.
 */
export const RARITY_WORDS: Record<ItemRarity, readonly string[]> = {
  normal: ['normal', '보통'],
  magic: ['magic', '마법'],
  rare: ['rare', '희귀'],
  set: ['set', '세트'],
  runeword: ['runeword', '룬어'],
  unique: ['unique', '고유'],
  crafted: ['crafted', '제작'],
};

/**
 * All an item's box says, lower case, in English and as the game's language reads it, and its rarity's words: what a
 * search looks through.
 */
export function itemText(item: Item, cls?: ClassName, level = 1, wearer?: Wearer): string {
  const box = describeItem(item, cls, level, wearer);
  const english = [box.name, box.base ?? '', item.base, ...box.lines.map((line) => line.text), ...RARITY_WORDS[item.rarity]];
  const shown = [trItem(box.name, item.rarity, item.base), box.base ? trItem(box.base) : '', ...box.lines.map((line) => tr(line.text))];
  return [...english, ...shown].join('\n').toLowerCase();
}

/** Whether `text` (itemText) has every word of the search. */
export function textMatches(text: string, words: readonly string[]): boolean {
  return words.every((word) => text.includes(word));
}

/**
 * What a search looks through for a stash tab's button (HOR-5756): the items on one of the hero's or the shared tabs,
 * and on the Uniques tab the uniques it keeps (a runeword's on each kind of base, HOR-6356), so one search says a kept unique matches too. It marked the hero's and
 * the shared tabs alone, and the Uniques tab's search was the only way to know.
 */
export function tabItems(stash: { tabs: Partial<Record<StashTab, readonly Placement[]>>; uniques: ReadonlyMap<string, readonly Item[]> }, tab: StashPage): Item[] {
  return tab === 'uniques' ? [...stash.uniques.values()].flat() : (stash.tabs[tab] ?? []).map((p) => p.item);
}
