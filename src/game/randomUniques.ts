// D2's random uniques (HOR-358): the gold-named boss with random mods and minions that most of an area's MonUMin/MonUMax
// placements become. D2Game's D2GAME_PopulateRoom_6FC67190 (D2MOO MonsterRegion.cpp) spawns each placement through
// sub_6FC6E8D0, whose sub_6FC6E940 makes it a champion one time in monumod.txt's first constant ('champion chance',
// 20 in 1.14) and otherwise a unique with the difficulty's index + 1 random mods (1, 2, 3), picked by monumod.txt's
// upick weights (6 each, none twice); D2GAME_SpawnMinions_6FC6F440 then gives a unique 3-6 minions. Its name is
// UniquePrefix.txt, UniqueSuffix.txt and UniqueAppellation.txt's, one of each.
import { DIFFICULTIES, type Difficulty } from './difficulty.ts';
import { trAs, translating } from './lang/index.ts';
import type { Element } from './types.ts';
import { simRandom } from './simRandom.ts';

/** monumod.txt's 'champion chance': the share of MonU placements that come as a champion pack rather than a unique. */
export const CHAMPION_CHANCE = 0.2;

/** A random unique's minions (D2GAME_SpawnMinions_6FC6F440's 3 and 6). */
export const RANDOM_UNIQUE_MINIONS: [number, number] = [3, 6];

/**
 * monumod.txt's mods a unique rolls (upick on the difficulty, 6 each; HOR-455 added Mana Burn and Multiple Shots).
 * Super uniques' extra ones on Nightmare and Hell come from it too (stage.ts withExtraMods).
 */
export const RANDOM_MODS = ['strong', 'fast', 'curse', 'resist', 'fire', 'lightning', 'cold', 'manahit', 'teleport', 'spectralhit', 'stoneskin', 'multishot', 'aura'];

/** monumod.txt's upick (Normal) is blank for Magic Resistant: it rolls on Nightmare and Hell only (upick (N), (H) 6). */
const NOT_ON_NORMAL: readonly string[] = ['resist'];

/** What of a monster's type sub_6FC6EC10 (D2MOO MonsterUnique.cpp) reads to let a mod roll on it. */
export type RollsOn = { ranged: readonly unknown[]; speed: number; family: string };

/**
 * Whether `mod` may roll on a monster of `type` (D2MOO sub_6FC6EC10): monumod.txt's fPick 2 keeps Multiple Shots off a
 * monster that fights in melee alone (MONSTATSFLAG_ISMELEE), fPick 3 Extra Fast off one with no walk, and exclude1
 * Lightning Enchanted off the Sand Leapers. fPick 1 (Teleportation: an A1 mode) holds for every monster that attacks.
 */
export function rollsOn(mod: string, type?: RollsOn) {
  if (!type) return true;
  if (mod === 'multishot') return type.ranged.length > 0;
  if (mod === 'fast') return type.speed > 0;
  if (mod === 'lightning') return type.family !== 'sandleaper';
  return true;
}

/**
 * The mods a unique's minions carry (HOR-412). D2GAME_SpawnMinions_6FC6F440 copies the unique's mods monumod.txt marks
 * xfer to each minion (all of RANDOM_MODS but Aura Enchanted), but sets them up on it as no unique's (D2MOO
 * MonsterUnique.cpp, bUnique false): Extra Strong and Extra Fast work, the three Enchanteds add their element to its
 * hits at the minions' share (enemies.ts ENCHANT_SHARE), Cold Enchanted's chill with it, and Mana Burn drains at that
 * share (MONSTERUNIQUE_UMod25_ManaSteal's minion constants). Cursed's Amplify Damage, Magic Resistant, Teleportation,
 * Spectral Hit, Stone Skin and Multiple Shots return before doing anything, and so do the Enchanteds' bursts
 * (Lightning's charged bolts when struck, Fire's blast and Cold's frost nova as it dies, combat.ts) and every mod's
 * resistances (MONSTERUNIQUE_UMod8_Resistant: modResists). Aura Enchanted isn't passed on (xfer 0), but its minions
 * stand in their leader's aura (monsterAuras.ts, HOR-455).
 */
export const MINION_MODS: readonly string[] = ['strong', 'fast', 'fire', 'lightning', 'cold', 'manahit'];

/** What of a unique's `mods` its minions carry (MINION_MODS). */
export function minionMods(mods: readonly string[]): string[] {
  return mods.filter((mod) => MINION_MODS.includes(mod));
}

/** The elements D2 counts a monster's immunities over (MONSTERUNIQUE_UMod8_Resistant): resistance 100 or more. */
const IMMUNITIES: readonly Element[] = ['fire', 'lightning', 'cold', 'poison', 'physical', 'magic'];

/**
 * A unique's or champion's resistances with what its mods add (HOR-455), by D2MOO MonsterUnique.cpp
 * MONSTERUNIQUE_UMod8_Resistant, which the Enchanteds, Mana Burn and the rest call as they're set up: nothing once it
 * has two immunities, counted before each addition; else Magic Resistant +40% to each of cold, fire and lightning, the
 * Enchanteds +75% to their element (Achmel's Poison Strike to poison), Mana Burn +20% magic, Spectral Hit +20% to each
 * of cold, fire and lightning still under 75%, and Stone Skin +50% physical (its doubled Defense has nothing to raise
 * here: every blow lands). No mod adds to an element it's already immune to, so -% to Enemy Resistance, Conviction and
 * Lower Resist can still break it (HOR-1010 for Magic Resistant, HOR-4173 for the rest: D2 adds the bonus on top, and a
 * Lightning Enchanted lightning immune at 175% or more never broke). A Ghostly champion's physical resistance is set to
 * 80% (UMod36_Ghostly). A minion is set up with bUnique false and gains none. Null when the mods change nothing.
 */
export function modResists(own: Partial<Record<Element, number>>, mods: readonly string[]): Partial<Record<Element, number>> | null {
  const resists = { ...own };
  let changed = false;
  const immunities = () => IMMUNITIES.filter((element) => (resists[element] ?? 0) >= 100).length;
  const add = (element: Element, by: number, below = 100) => {
    if (immunities() >= 2 || (resists[element] ?? 0) >= below) return;
    resists[element] = (resists[element] ?? 0) + by;
    changed = true;
  };
  for (const mod of mods) {
    if (mod === 'resist') for (const element of ['cold', 'fire', 'lightning'] as const) add(element, 40);
    else if (mod === 'fire' || mod === 'cold' || mod === 'lightning') add(mod, 75);
    else if (mod === 'poisonhit') add('poison', 75);
    else if (mod === 'manahit') add('magic', 20);
    else if (mod === 'spectralhit') for (const element of ['cold', 'fire', 'lightning'] as const) add(element, 20, 75);
    else if (mod === 'stoneskin') add('physical', 50);
    // MONSTERUNIQUE_UMod36_Ghostly sets STAT_DAMAGERESIST to 80, whatever it had, immunities or none (HOR-1007).
    else if (mod === 'ghostly') {
      resists.physical = 80;
      changed = true;
    }
  }
  return changed ? resists : null;
}

const PREFIXES = [
  'Gloom', 'Gray', 'Dire', 'Black', 'Shadow', 'Haze', 'Wind', 'Storm', 'Warp', 'Night', 'Moon', 'Star', 'Pit', 'Flame',
  'Ice', 'Seethe', 'Sharp', 'Ash', 'Blade', 'Steel', 'Stone', 'Rust', 'Mold', 'Blight', 'Plague', 'Rot', 'Ooze', 'Puke',
  'Snot', 'Bile', 'Blood', 'Pulse', 'Gut', 'Gore', 'Flesh', 'Bone', 'Spine', 'Mind', 'Spirit', 'Soul', 'Wrath', 'Grief',
  'Foul', 'Vile', 'Sin', 'Chaos', 'Dread', 'Doom', 'Bane', 'Death', 'Viper', 'Dragon', 'Devil',
];
const SUFFIXES = [
  'Touch', 'Spell', 'Feast', 'Wound', 'Grin', 'Maim', 'Hack', 'Bite', 'Rend', 'Burn', 'Ripper', 'Kill', 'Call', 'Vex',
  'Jade', 'Web', 'Shield', 'Killer', 'Razor', 'Drinker', 'Shifter', 'Crawler', 'Dancer', 'Bender', 'Weaver', 'Eater',
  'Widow', 'Maggot', 'Spawn', 'Wight', 'Grumble', 'Growler', 'Snarl', 'Wolf', 'Crow', 'Hawk', 'Cloud', 'Bang', 'Head',
  'Skull', 'Brow', 'Eye', 'Maw', 'Tongue', 'Fang', 'Horn', 'Thorn', 'Claw', 'Fist', 'Heart', 'Shank', 'Skin', 'Wing',
  'Pox', 'Fester', 'Blister', 'Pus', 'Slime', 'Drool', 'Froth', 'Sludge', 'Venom', 'Poison', 'Break', 'Shard', 'Flame',
  'Maul', 'Thirst', 'Lust',
];
const APPELLATIONS = [
  'the Hammer', 'the Axe', 'the Sharp', 'the Jagged', 'the Flayer', 'the Slasher', 'the Impaler', 'the Hunter',
  'the Slayer', 'the Mauler', 'the Destroyer', 'the Quick', 'the Witch', 'the Mad', 'the Wraith', 'the Shade', 'the Dead',
  'the Unholy', 'the Howler', 'the Grim', 'the Dark', 'the Tainted', 'the Unclean', 'the Hungry', 'the Cold',
];

const pick = <T>(list: readonly T[]): T => list[Math.floor(simRandom() * list.length)];

/** A random unique's name, as D2 strings it: "Gloom Fang the Hungry". */
export function randomUniqueName() {
  return `${pick(PREFIXES)} ${pick(SUFFIXES)} ${pick(APPELLATIONS)}`;
}

/** A random unique's name's three picks, prefix, suffix and appellation, or null for any other name (Bishibosh). */
export function randomUniqueParts(name: string): [prefix: string, suffix: string, appellation: string] | null {
  const m = /^(\S+) (\S+) (the \S+)$/.exec(name);
  return m && PREFIXES.includes(m[1]) && SUFFIXES.includes(m[2]) && APPELLATIONS.includes(m[3]) ? [m[1], m[2], m[3]] : null;
}

/** Every pick a random unique's name is made of, for the Korean coverage (HOR-1076). */
export const RANDOM_UNIQUE_WORDS: readonly string[] = [...PREFIXES, ...SUFFIXES, ...APPELLATIONS];

/**
 * A monster's name in Korean (HOR-1076), by `as` (Translator.translateAs): a random unique's from its three picks by
 * ko.json's "unique:" entries (D2R's UniquePrefix, UniqueSuffix and UniqueAppellation strings), in D2R's koKR
 * Monster2Format, "%2 %0 %1", the appellation first ("Gloom Fang the Hungry" is 굶주린 자 음침한 송곳니); in Chinese its
 * zhCN "%2%0%1", run together (HOR-8561); any other by its "monster:" entry (D2R's monsters strings: Spike Fiend is
 * 쐐기 마귀), else as the plain table has it.
 */
export function koreanMonsterName(as: (context: string, text: string) => string, name: string) {
  const parts = randomUniqueParts(name);
  if (!parts) return as('monster', name);
  const [prefix, suffix, appellation] = parts.map((part) => as('unique', part));
  const join = /[一-鿿]/.test(appellation + prefix + suffix) ? '' : ' ';
  return [appellation, prefix, suffix].join(join);
}

/** A monster's name in the game's language: koreanMonsterName in Korean, as it is in English. */
export function trMonster(name: string) {
  return translating() ? koreanMonsterName(trAs, name) : name;
}

/**
 * `count` of RANDOM_MODS none of `mods` has, none twice (fewer if the pool runs out): those that roll on `difficulty`
 * (upick) and on a monster of `type` (rollsOn).
 */
export function randomMods(count: number, mods: string[] = [], difficulty: Difficulty = 'normal', type?: RollsOn): string[] {
  const pool = RANDOM_MODS.filter((mod) => !mods.includes(mod) && !(difficulty === 'normal' && NOT_ON_NORMAL.includes(mod)) && rollsOn(mod, type));
  const picked: string[] = [];
  for (let i = 0; i < count && pool.length; i++) picked.push(...pool.splice(Math.floor(simRandom() * pool.length), 1));
  return picked;
}

/** A random unique's mods on `difficulty`: one on Normal, two on Nightmare, three in Hell (D2MOO: nDifficulty + 1). */
export function randomUniqueMods(difficulty: Difficulty, type?: RollsOn) {
  return randomMods(DIFFICULTIES.indexOf(difficulty) + 1, [], difficulty, type);
}

/** Whether a MonU placement comes as a random unique (else a champion pack). */
export function rollsUnique() {
  return simRandom() >= CHAMPION_CHANCE;
}
