// A letter to Diablo (HOR-9204, the Christmas event: christmas.ts): a player's idea on Discord, the owner's yes on 6 Dec
// ("Dear Diablo"). Once a hero has brought back all 48 stolen presents (Krampus's Hide given, quests.ts hideGiven), the
// camp's tree offers "Write to Diablo" while the event runs: the hero signs one letter and picks one wish, and Diablo
// answers. Once a save, never again (ChristmasRecord.letter). The wishes are the owner's (6 Dec), each a gift the game
// already makes and checks somewhere else, so the letter adds a choice and nothing new for the server to trust:
//
//  - 99 Burning Essences of Terror, a full stack (the tree's present gives 10-99).
//  - The Stone of Jordan, and a Grand Charm skiller of a tree the hero picks: real rolls at the tree's item level
//    (christmasGift.ts GIFT_LEVEL) from the action's seed, as the daily present's.
//  - The three Pandemonium keys, one of each (pandemonium.ts KEY_CODES), into the save's counts as a key walked onto.
//  - 15 Festering Essences of Destruction and 15 Charged Essences of Hatred, Tools of the Trade's (the owner, 6 Dec:
//    "ok 15/15"; about an hour and three quarters of its full runs).
//  - One temper that always takes, on an item and a line the hero picks: the Forge's own temper (leaderboard/forge.ts
//    forgeTry) with its two draws chosen, so it refuses what the Forge refuses (a magic item, one at its cap) and leaves
//    the item in a state the Forge could reach, which the online check already accepts (itemCheck.ts forgeFault).
//
// Left out on purpose (the review of 6 Dec): any unique of the player's choice, chosen numbers, crafted items, a Hellforge.
import type { ClassName } from './classes/kit.ts';
import { TOUCH } from './config.ts';
import { CLASS_TREES, SKILL_PAGES, treeStat, type SkillPage } from './classes/trees.ts';
import { GIFT_LEVEL } from './christmasGift.ts';
import { DESTRUCTION_ESSENCE, HATRED_ESSENCE, makeEssence, makeUnique, rollBase, TERROR_ESSENCE, type Item } from './items.ts';

// The wishes and the save's record of the letter, beside the rest of the event's record (quests.ts ChristmasRecord).
import type { Wish } from './quests.ts';
export { readLetter, WISHES, type Wish } from './quests.ts';

/** The Burning Essences of Terror the first wish gives: a full stack (items.ts STACK_MOST). */
export const LETTER_ESSENCES = 99;

/** Each of Tools of the Trade's two essences the fifth wish gives (the owner, 6 Dec: 15/15). */
export const LETTER_CRAFT = 15;

/**
 * How many Grand Charms the skiller wish rolls at most for the tree picked: each a real roll (rollBase), kept once it
 * has that tree. About 1 in 60 has a given tree of the class's three; past this many (never seen: 1 in e^33), the last.
 */
const SKILLER_TRIES = 2_000;

/** Whether `item` raises `cls`'s tree `page`: a skiller of it. */
export const isSkillerOfTree = (item: Item, cls: ClassName, page: SkillPage) => item.mods.some((m) => m.stat === treeStat(cls, page));

/** A Grand Charm skiller of `cls`'s tree `page`, every number from the action's seed. */
export function rollTreeSkiller(cls: ClassName, page: SkillPage): Item {
  let charm = rollBase('Grand Charm', 'magic', GIFT_LEVEL, GIFT_LEVEL, cls);
  for (let i = 1; i < SKILLER_TRIES && !isSkillerOfTree(charm, cls, page); i++) charm = rollBase('Grand Charm', 'magic', GIFT_LEVEL, GIFT_LEVEL, cls);
  return charm;
}

/** The Stone of Jordan the second wish rolls. */
export const letterSoj = () => makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, GIFT_LEVEL, GIFT_LEVEL);

/** The essences the first and fifth wishes give, as stacks the save's counts take in (essences.ts intoCount). */
export function letterEssences(wish: 'essences' | 'craft'): Item[] {
  if (wish === 'essences') return [makeEssence(GIFT_LEVEL, LETTER_ESSENCES, TERROR_ESSENCE)];
  return [makeEssence(GIFT_LEVEL, LETTER_CRAFT, DESTRUCTION_ESSENCE), makeEssence(GIFT_LEVEL, LETTER_CRAFT, HATRED_ESSENCE)];
}

/** A skill page from a request: 1-3, else null. */
export const readPage = (raw: unknown): SkillPage | null => ((SKILL_PAGES as readonly unknown[]).includes(raw) ? (raw as SkillPage) : null);

/** The tree's name for the letter's line ("Fire Spells"). */
export const treeName = (cls: ClassName, page: SkillPage) => CLASS_TREES[cls].trees[page - 1].name;

// ——— What the camp says ———

/** The tree's lines while the letter waits: the day's present, and the letter. */
export const OPEN_PRESENT = "Open today's present";
export const WRITE_TO_DIABLO = 'Write to Diablo';

/** The letter as the hero writes it, over the wishes. */
export const LETTER_LINES = ['Dear Diablo,', 'I took back every present your servant stole.', 'This Christmas, I wish for...'] as const;

/** Each wish as the letter lists it, and its small line under it. */
export const WISH_LABELS: Record<Wish, { label: string; note: string }> = {
  essences: { label: '99 Burning Essences of Terror', note: "For Charsi's Forge" },
  soj: { label: 'The Stone of Jordan', note: 'A unique ring' },
  skiller: { label: 'A Grand Charm skiller', note: 'Of a skill tree you pick' },
  keys: { label: 'The three Pandemonium keys', note: 'Terror, Hate and Destruction' },
  craft: { label: '15 Festering and 15 Charged Essences', note: 'For Tools of the Trade' },
  temper: { label: 'A sure temper', note: 'On an item and a line you pick' },
};

/** The second click's warning, under the wish armed: the letter is written once. */
export const LETTER_AGAIN = TOUCH ? 'Tap again to sign and burn the letter. You can write only one.' : 'Click again to sign and burn the letter. You can write only one.';

/** The temper wish's lists: its items, then its lines, and with none to temper. */
export const PICK_ITEM = 'Pick an item to temper';
export const PICK_LINE = 'Pick the line';
export const NOTHING_TO_TEMPER = 'Nothing you wear can be tempered';

/** Diablo's answer as the letter burns, and the tree's line once it has. */
export const DIABLO_ANSWERS = 'You took back what my servant stole. Take this, and remember who gave it.';
export const LETTER_SENT = 'Diablo has answered your letter.';
