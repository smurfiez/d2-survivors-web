// A present a day at the camp's Christmas tree (HOR-9090, the Christmas event: christmas.ts): while the event runs, the
// tree gives one present a day, a save's, its day the UTC day of the action (online the server's stamp). What it can be
// is the owner's (4 Dec: "more meaningful rewards. like no socket essence but temper essence and about 10-100, rare
// jewels, skiller charms, a soj"): a stack of Burning Essences of Terror, a rare jewel, a Grand Charm skiller of the
// hero's class, a unique ring or amulet, or The Stone of Jordan, each a real roll at item level 85 (GIFT_LEVEL), so the
// leaderboard's check rolls it again from its seed. Rolled from the action's seed (saveActions.ts christmasGift), so
// online the server's present is the copy's. Every hero gets as many as days she takes one: at most 27 over the event.
import type { ClassName } from './classes/kit.ts';
import { JEWEL, makeEssence, makeUnique, pickJewelleryUnique, rollBase, TERROR_ESSENCE, type Item } from './items.ts';
import { SKILL_PAGES, treeStat } from './classes/trees.ts';
import { simRandom } from './simRandom.ts';

/** A day in milliseconds. */
const DAY = 86_400_000;

/** The UTC day number of a millisecond stamp: a present's day (Save.christmasGift). */
export const giftDay = (at: number) => Math.floor(at / DAY);

/** Whether the tree has a present for the save on the day of `at`: none taken that day yet. */
export const giftDue = (last: number | undefined, at: number) => last !== giftDay(at);

/** The save's record of the last present's day, strictly: a whole day number, else none. */
export function readGiftDay(raw: unknown): number | undefined {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < 1_000_000 ? raw : undefined;
}

/** The item level of every present: Hell's Act V monsters', where a skiller and every jewellery unique are in reach. */
export const GIFT_LEVEL = 85;

/**
 * The largest present, a Grand Charm (1x3): the room the tree asks for before it rolls (saveActions.ts christmasGift),
 * so a refusal for room never comes after the roll, and a bag kept nearly full can't turn a present down for another.
 */
export const GIFT_ROOM: Item = { id: 'gift-room', base: 'Grand Charm', type: 'charm', rarity: 'magic', name: 'Grand Charm', level: GIFT_LEVEL, mods: [] };

/** What a present can be, by weight, out of 100. */
export const GIFT_KINDS = [
  { kind: 'essences', weight: 35 },
  { kind: 'jewel', weight: 25 },
  { kind: 'skiller', weight: 20 },
  { kind: 'jewellery', weight: 15 },
  { kind: 'soj', weight: 5 },
] as const;

/** A stack of Burning Essences of Terror: from the first to the second, the second a stack's most (items.ts STACK_MOST). */
export const GIFT_ESSENCES = [10, 99] as const;

/**
 * How many Grand Charms a skiller present rolls at most for one of the hero's class's trees: each a real roll (rollBase),
 * kept only once it has one, so its seed rolls it again. About 1 in 20 has one; past this many, the last one rolled.
 */
const SKILLER_TRIES = 2_000;

function pick<T>(list: readonly T[], weight: (entry: T) => number): T {
  let roll = simRandom() * list.reduce((sum, entry) => sum + weight(entry), 0);
  for (const entry of list) {
    roll -= weight(entry);
    if (roll < 0) return entry;
  }
  return list[list.length - 1];
}

/** Whether `item` raises one of `cls`'s skill trees: a Grand Charm skiller of hers. */
export function isSkillerOf(item: Item, cls: ClassName) {
  const trees = new Set<string>(SKILL_PAGES.map((page) => treeStat(cls, page)));
  return item.mods.some((m) => trees.has(m.stat));
}

/** A Grand Charm skiller of `cls`'s, rolled until one has a tree of hers (SKILLER_TRIES). */
function rollSkiller(cls: ClassName): Item {
  let charm = rollBase('Grand Charm', 'magic', GIFT_LEVEL, GIFT_LEVEL, cls);
  for (let i = 1; i < SKILLER_TRIES && !isSkillerOf(charm, cls); i++) charm = rollBase('Grand Charm', 'magic', GIFT_LEVEL, GIFT_LEVEL, cls);
  return charm;
}

/** A present for `cls`'s hero: every number from simRandom (the action's seed). */
export function rollGift(cls: ClassName): Item {
  const { kind } = pick(GIFT_KINDS, (entry) => entry.weight);
  if (kind === 'essences') {
    const [least, most] = GIFT_ESSENCES;
    return makeEssence(GIFT_LEVEL, least + Math.floor(simRandom() * (most - least + 1)), TERROR_ESSENCE);
  }
  if (kind === 'jewel') return rollBase(JEWEL, 'rare', GIFT_LEVEL, GIFT_LEVEL, cls);
  if (kind === 'skiller') return rollSkiller(cls);
  const unique = kind === 'jewellery' ? pickJewelleryUnique(GIFT_LEVEL) : null;
  return makeUnique(unique ?? { name: 'The Stone of Jordan', base: 'Ring' }, GIFT_LEVEL, GIFT_LEVEL);
}

/** The tree's line for a present given, and once the day's is taken. */
export const GIFT_GIVEN = 'A present from the Rogues! Come back tomorrow for another.';
export const GIFT_TAKEN = "You've opened today's present. Come back tomorrow for another.";
