import { installedClasses, warlockInstalled } from '../classes/warlockInstalled.ts';
// The Siege's run-only levels and boons (HOR-8155, docs/design/2026-11-17-pit-and-endless.md "Run-only levels and
// boons"): kills fill a bar of the run's own, and each of its levels pauses on three boon cards, pick one, as a level-up
// does (upgrades.ts rollLevelUp), with Reroll, Skip and Banish of their own. A boon lasts the run and nothing of it banks.
//
//  - The pool is D2's: +% damage of a type (D2's item_passive_<element>_mastery, "+N% to Fire Skill Damage", and
//    Enhanced Damage for physical), Faster Cast Rate to D2's breakpoints, another class's skill as D2's oskill
//    ("+N to Teleport", HOR-180) and another class's passive at a level, the same oskill line. It starts with the
//    oskills D2's own items give (VETTED_SKILLS, VETTED_PASSIVES): each was played on every other class's body, in
//    lockstep with and without its art, before it joined (tests/siegeBoonsArt.test.ts, HOR-8157's rule).
//  - Rarity is D2's item colours, white, blue, yellow and gold (`BoonRarity`), each a bigger number for the same boon,
//    weighed by the run's depth (its run level), never Magic Find (the lead's pick, the owner's yes on the draft).
//  - The boons reach the hero as one charm of the run's own (boonCharm): its mods are the boons' D2 stats, worn beside
//    the Charms window's, so the gear's own paths give them (items.ts applyGear: the masteries, Enhanced Damage, Faster
//    Cast Rate; gearSkills.ts: an oskill's skill cast as a charge that never runs out, an oskill's passive held at its
//    levels). The run puts it among her charms (Game charmsFor) and wears it again after each pick (refreshGear).
//  - A caster is dealt no weapon skill (HOR-8766, a player from the beta found the cards made for melee heroes; the
//    owner: "fix it"): WEAPON_BOONS go only to a hero whose main
//    damage skill strikes with her weapon (weaponHero). D2's items' caster oskills are nearly all the Sorceress's own,
//    which she's never offered, so her skill cards were one caster's to six melee ones.
//  - Every draw is the run's seeded simRandom, as the level-up cards' are, and each pick, reroll, skip and banish is a
//    command of the boon screen's ('boons', commands.ts SCREEN_CALLS), so a replay of the run's log draws and picks the
//    same (tests/siegeBoonsReplay.test.ts).
//  - Now and then an elite's chest is D2's golden sparkly chest instead (HOR-8746, a player's idea, the owner's yes): walked
//    onto, it deals one boon, taken or left for free (pickups.ts BOON_CHEST_CHANCE, boonChestFound).
import { SimMath } from '../simMath.ts';
import { simRandom } from '../simRandom.ts';
import { ALL_SKILLS, CLASS_PASSIVES, kitFor, ROSTER } from '../classes/index.ts';
import { dealsWeaponBlows } from '../weaponBlows.ts';
import type { ClassName } from '../classes/kit.ts';
import type { Item, Mod, StatId } from '../items.ts';
import { applyRunPowerUps, type Save } from '../meta.ts';
import type { Element, PassiveId, Player, SkillId } from '../types.ts';

/** D2's item colours a boon card wears: white, blue (magic), yellow (rare), gold (unique). */
export type BoonRarity = 'normal' | 'magic' | 'rare' | 'unique';
export const BOON_RARITIES: readonly BoonRarity[] = ['normal', 'magic', 'rare', 'unique'];

/** What a boon gives: one line of a D2 item's. */
export type Boon =
  /** +% damage of a type: D2's "+N% to Fire Skill Damage" (passive_fire_mastery and its kin), Enhanced Damage for physical. */
  | { kind: 'damage'; element: Element }
  /** Faster Cast Rate, to D2's breakpoints for her class (FCR_BREAKPOINTS). */
  | { kind: 'fcr' }
  /** Another class's skill, D2's oskill "+N to <skill>": cast from the charm at those levels. */
  | { kind: 'skill'; id: SkillId; cls: ClassName }
  /** Another class's passive at a level, the same oskill line: held at those levels. */
  | { kind: 'passive'; id: PassiveId; cls: ClassName };

/** A card on offer: its boon, its colour and its number at that colour. */
export interface BoonCard {
  boon: Boon;
  rarity: BoonRarity;
  /** The percent (damage, Faster Cast Rate) or the levels (a skill, a passive) it adds. */
  value: number;
}

/**
 * The other classes' skills D2's own items give as an oskill (uniques.txt, runes.txt and sets.txt's
 * item_nonclassskill): Enigma's Teleport, Dragonscale's Hydra, Flamebellow's Inferno, Trang-Oul's Fire Ball, Fire Wall
 * and Meteor; Call to Arms' Battle Orders, Battle Command and Battle Cry, Passion's Berserk, Chaos' Whirlwind;
 * Frostwind's Arctic Blast, Wolfhowl's Werewolf, The Beast's Werebear; Kingslayer's Vengeance, Passion's Zeal;
 * Widowmaker's Guided Arrow, Harmony's Valkyrie. The Necromancer's and the Assassin's skills are on no D2 item's oskill
 * line, so none of theirs yet. Each is played on every other class's body with its art and without before it stays
 * here (tests/siegeBoonsArt.test.ts).
 */
export const VETTED_SKILLS: readonly SkillId[] = [
  'teleport',
  'hydra',
  'inferno',
  'fireBall',
  'fireWall',
  'meteor',
  'battleOrders',
  'battleCommand',
  'battleCry',
  'berserk',
  'whirlwind',
  'arcticBlast',
  'wearwolf',
  'wearbear',
  'vengeance',
  'zeal',
  'guidedArrow',
  'valkyrie',
  // The Warlock's, in his playtest alone (HOR-4429): D2R's one oskill line of his, a runeword's +1-3 to Abyss. His
  // other skills on D2R's items are procs (Miasma Chains, Psychic Ward, the sigils), which no boon is.
  ...(warlockInstalled ? ['abyss'] : []),
] as SkillId[];

/**
 * The other classes' passives D2's items give as an oskill: Insight's and Peace's Critical Strike, Enlightenment's
 * Warmth, Trang-Oul's Fire Mastery, Wolfhowl's Feral Rage, Wolfhowl's and The Beast's Lycanthropy.
 */
export const VETTED_PASSIVES: readonly PassiveId[] = ['criticalStrike', 'warmth', 'fireMastery', 'feralRage', 'shapeShifting'] as PassiveId[];

/**
 * A passive that works only in a form a boon gives (D2's: Feral Rage in the werewolf, Lycanthropy in a wereform): on
 * another class it's offered only once she holds one of those as a boon, or it would do nothing.
 */
const NEEDS: Partial<Record<string, readonly SkillId[]>> = {
  feralRage: ['wearwolf'] as SkillId[],
  shapeShifting: ['wearwolf', 'wearbear'] as SkillId[],
};

/** The damage types a boon raises, as ELEMENTS. */
export const BOON_ELEMENTS: readonly Element[] = ['fire', 'cold', 'lightning', 'poison', 'magic', 'physical'];

/** The item stat a damage boon is: D2's skill-damage mastery of the element, Enhanced Damage for physical. */
export const DAMAGE_STAT: Record<Element, StatId> = {
  fire: 'fireMastery',
  cold: 'coldMastery',
  lightning: 'lightningMastery',
  poison: 'poisonMastery',
  magic: 'magicMastery',
  physical: 'enhancedDamage',
};

/** A damage boon's percent at each colour: white, blue, yellow, gold (Hades' Common to Heroic, about ×1, ×1.5, ×2.5, ×4). */
export const DAMAGE_STEPS = [10, 15, 25, 40] as const;
/** A skill's levels at each colour, as D2's oskill lines run (Call to Arms' 1-6, Wolfhowl's 3-6). */
export const SKILL_STEPS = [1, 2, 3, 5] as const;
/** A passive's levels at each colour. */
export const PASSIVE_STEPS = [1, 2, 3, 4] as const;
/** How many of her class's next Faster Cast Rate breakpoints a boon reaches at each colour. */
export const FCR_STEPS = [1, 2, 3, 4] as const;
/** The most levels the boons give one skill: D2's 20 hard points. */
export const SKILL_MOST = 20;

/**
 * D2 1.14d's Faster Cast Rate breakpoints, each class's (human form): the FCR at which her cast takes a frame less.
 * This game's recharge has no frames to fall on (fcr.ts), so the boon gives the step to them: a number a D2 player knows.
 */
export const FCR_BREAKPOINTS = installedClasses<Record<ClassName, readonly number[]>>({
  warlock: [9, 18, 30, 48, 75, 125],
  amazon: [7, 14, 22, 32, 48, 68, 99, 152],
  assassin: [8, 16, 27, 42, 65, 102, 174],
  barbarian: [9, 20, 37, 63, 105, 200],
  druid: [4, 10, 19, 30, 46, 68, 99, 163],
  necromancer: [9, 18, 30, 48, 75, 125],
  paladin: [9, 18, 30, 48, 75, 125],
  sorceress: [9, 20, 37, 63, 105, 200],
});

/** How heavily each kind is drawn, a boon apiece: the damage types and Faster Cast Rate a little over a skill or a passive. */
const KIND_WEIGHT: Record<Boon['kind'], number> = { damage: 3, fcr: 3, skill: 2, passive: 2 };

/**
 * Kills the first run level takes: 400 since 28 Nov (HOR-8726), every level twice the kills it took. The owner, from
 * the beta: "getting new card picks is too fast" (a level-99 Assassin's Siege: 16 run levels in 15 minutes, ten by
 * minute 5; now 12, the fifth at about 3.4 minutes).
 */
export const RUN_LEVEL_KILLS = 400;
/** Each run level after takes this many times the last. */
export const RUN_LEVEL_GROWTH = 1.16;

/**
 * Kills from run level `level` to the next (0 to 1 is the first): 400, then 16% more each. At the kills a minute the
 * Terror records measured (docs/balance/2026-11-17-terror-d2a-bosses.md: 440-650 a minute for a mid hero, 1,000-2,700
 * at depth), the first comes 9-55 s in, a mid hero's fifth about 5 minutes in: 16-22 picks in 25 minutes for a strong
 * hero, 9-11 by a mid one's wall (runs.md, The Siege's run levels and boons). Until 28 Nov the first took 200 (HOR-8726):
 * measured then on the live heroes in The Siege (18 Nov, docs/balance/2026-11-18-endgame-measured.md), run level 14-18
 * at a mid hero's wall, 19-24 at a strong one's.
 */
export function runLevelKills(level: number): number {
  return Math.round(RUN_LEVEL_KILLS * SimMath.pow(RUN_LEVEL_GROWTH, Math.max(0, level)));
}

/**
 * The colours' weights at run level `level`: white 70, blue 25, yellow 5 at the first, gold from the sixth, and by the
 * twenty-fifth 10, 35, 35 and 25. The run's depth decides it, never Magic Find (Magic Find is a farm stat and The Siege
 * is the farm: it would count twice). Measured and kept (18 Nov, docs/balance/2026-11-18-endgame-measured.md): a damage
 * boon taken averaged +14% over run levels 1-10 and +20-22% over 11-20, and her main element held +65-160% at her
 * wall, the masteries multiplying her own (combat.ts elementPool). The walls stood near the tiers the hero alone meets
 * them (the endgame economy's model; the temper2 Sorceress's 1.5 times deeper), no run ran away, so the damage boons
 * need no ceiling yet.
 */
export function rarityWeights(level: number): [number, number, number, number] {
  const l = Math.max(0, level - 1);
  return [Math.max(10, 70 - 2.5 * l), Math.min(35, 25 + 0.5 * l), Math.min(35, 5 + 1.25 * l), Math.min(25, Math.max(0, 1.25 * (l - 4)))];
}

/** A boon's key: what a banish names, and what the boons held are counted by. */
export function boonKey(boon: Boon): string {
  switch (boon.kind) {
    case 'damage':
      return `damage:${boon.element}`;
    case 'fcr':
      return 'fcr';
    default:
      return `${boon.kind}:${boon.id}`;
  }
}

/** The class whose kit a skill or passive is, or null. */
export function ownerClass(id: string): ClassName | null {
  for (const { id: cls } of ROSTER) {
    const kit = kitFor(cls);
    if (kit && (Object.hasOwn(kit.skills, id) || Object.hasOwn(kit.passives, id))) return cls;
  }
  return null;
}

/** A run's boons: its bar, its picks and its Reroll, Skip and Banish. Plain data, saved with the run as it is (saveBoons). */
export interface BoonState {
  /** The hero's class: the boons are other classes' skills and passives. */
  cls: ClassName;
  /** Run levels reached. */
  level: number;
  /** Kills toward the next. */
  kills: number;
  /** Run levels whose cards wait: the run offers them as it can (boonsRun.ts offerRunLevel). */
  owed: number;
  /**
   * Golden boon chests opened this run (HOR-8746), each one boon card more than its run levels deal. Absent until the
   * first: a run with none saves as it did before.
   */
  found?: number;
  /** Of those, the ones whose card still waits (one card, taken or left), offered before a run level's hand. */
  chestOwed?: number;
  /** What the boons give, by boonKey: the percent or the levels, every pick of it added. */
  held: Record<string, number>;
  /** Each pick in order: its key, colour and number. */
  picks: { key: string; rarity: BoonRarity; value: number }[];
  /** Boons banished for the run, by boonKey. */
  banished: string[];
  rerolls: number;
  skips: number;
  banishes: number;
}

/** A run's Reroll, Skip and Banish before Charsi's ranks: the level-up's two of each (upgrades.ts newBuild). */
export const BOON_ALLOWANCE = 2;

/**
 * A new run's boons for a hero of `cls`: no level, nothing held, and the boon cards' own Reroll, Skip and Banish, two of
 * each and one more a rank of Charsi's Reroll, Skip and Banish (meta.ts applyRunPowerUps), as the level-up's.
 */
export function newBoons(cls: ClassName, save?: Pick<Save, 'ranks'>): BoonState {
  const allowance = { rerolls: BOON_ALLOWANCE, skips: BOON_ALLOWANCE, banishes: BOON_ALLOWANCE, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 } };
  if (save) applyRunPowerUps(save as Save, allowance);
  return { cls, level: 0, kills: 0, owed: 0, held: {}, picks: [], banished: [], rerolls: allowance.rerolls, skips: allowance.skips, banishes: allowance.banishes };
}

/** A golden boon chest opened (HOR-8746): one boon card owed, apart from the run levels' hands. */
export function boonChestFound(state: BoonState) {
  state.found = (state.found ?? 0) + 1;
  state.chestOwed = (state.chestOwed ?? 0) + 1;
}

/** `n` kills into the run's bar: the run levels it gained, each owed a hand of cards. */
export function boonKills(state: BoonState, n = 1): number {
  state.kills += n;
  let gained = 0;
  for (let need = runLevelKills(state.level); state.kills >= need; need = runLevelKills(state.level)) {
    state.kills -= need;
    state.level++;
    state.owed++;
    gained++;
  }
  return gained;
}

/** The bar as a HUD line reads it: the run level, the kills toward the next and how many that takes. */
export function boonBar(state: BoonState) {
  const need = runLevelKills(state.level);
  return { level: state.level, kills: state.kills, need, share: need > 0 ? state.kills / need : 0 };
}

/** Every boon there is for a hero of `cls`: the damage types, Faster Cast Rate, and the other classes' vetted skills and passives. */
export function boonPool(cls: ClassName): Boon[] {
  const pool: Boon[] = BOON_ELEMENTS.map((element) => ({ kind: 'damage', element }) as Boon);
  pool.push({ kind: 'fcr' });
  for (const id of VETTED_SKILLS) {
    const owner = ownerClass(id);
    if (owner && owner !== cls) pool.push({ kind: 'skill', id, cls: owner });
  }
  for (const id of VETTED_PASSIVES) {
    const owner = ownerClass(id);
    if (owner && owner !== cls) pool.push({ kind: 'passive', id, cls: owner });
  }
  return pool;
}

/** Her Faster Cast Rate pool (Player.fcr), the total D2's breakpoints are read against. */
const fcrOf = (player?: Pick<Player, 'fcr'>) => player?.fcr ?? 0;

/**
 * What `boon` at colour `rarity` adds for her now, or 0 when it can add nothing (a skill at D2's 20, a passive at its
 * most, Faster Cast Rate past her class's last breakpoint).
 */
export function boonValue(state: BoonState, boon: Boon, rarity: BoonRarity, player?: Pick<Player, 'fcr'>): number {
  const step = BOON_RARITIES.indexOf(rarity);
  const held = state.held[boonKey(boon)] ?? 0;
  switch (boon.kind) {
    case 'damage':
      return DAMAGE_STEPS[step];
    case 'fcr': {
      // Her next breakpoints past the pool she has, the colour's count of them on: the last she can reach.
      const fcr = fcrOf(player);
      const ahead = FCR_BREAKPOINTS[state.cls].filter((at) => at > fcr);
      if (!ahead.length) return 0;
      return ahead[Math.min(FCR_STEPS[step], ahead.length) - 1] - fcr;
    }
    case 'skill':
      return Math.max(0, Math.min(SKILL_STEPS[step], SKILL_MOST - held));
    case 'passive': {
      const most = (CLASS_PASSIVES as Record<string, { maxLevel: number }>)[boon.id]?.maxLevel ?? 0;
      return Math.max(0, Math.min(PASSIVE_STEPS[step], most - held));
    }
  }
}

/**
 * The skills dealt only to a hero who fights with her weapon (HOR-8766): those that strike with it (Berserk, Whirlwind,
 * Vengeance, Zeal, Guided Arrow's bow) and the wereforms, which turn her into a beast that strikes as one. A caster's
 * spells take nothing from them.
 */
export const WEAPON_BOONS: readonly SkillId[] = ['berserk', 'whirlwind', 'vengeance', 'zeal', 'guidedArrow', 'wearwolf', 'wearbear'] as SkillId[];

/**
 * Whether a hero with `skills` learned fights with her weapon (HOR-8766): her main damage skill, the one with the most
 * points (the first of them on a tie), strikes with it (weaponBlows.ts, a fact of the skill). One with no damage skill
 * yet counts as one, as every hand was before. Read from her build as a hand is dealt, so her replay deals the same.
 */
export function weaponHero(skills: readonly { id: string; level: number }[]): boolean {
  let main: { id: string; level: number } | null = null;
  for (const s of skills) {
    if (s.level <= 0 || !(ALL_SKILLS as Record<string, { damage?: unknown }>)[s.id]?.damage) continue;
    if (!main || s.level > main.level) main = s;
  }
  return !main || dealsWeaponBlows(main.id);
}

/**
 * The element of her main damage skill, as weaponHero reads it (her highest-level skill that deals damage): its D2
 * EType (kit.ts `element`), physical for a weapon blow or a skill with none. Null with no damage skill.
 */
export function mainElement(skills: readonly { id: string; level: number }[]): Element | null {
  let main: { id: string; level: number } | null = null;
  for (const s of skills) {
    if (s.level <= 0 || !(ALL_SKILLS as Record<string, { damage?: unknown }>)[s.id]?.damage) continue;
    if (!main || s.level > main.level) main = s;
  }
  if (!main) return null;
  if (dealsWeaponBlows(main.id)) return 'physical';
  return (ALL_SKILLS as Record<string, { element?: Element }>)[main.id]?.element ?? 'physical';
}

/** How Auto-pick ranks a card's colour, past what it does for her. */
const RARITY_RANK: Record<BoonRarity, number> = { normal: 0, magic: 1, rare: 2, unique: 3 };

/**
 * The card The Siege's Auto-pick takes from a hand (HOR-8856, the owner, 30 Nov: "a toggle on 1st pick of the run for
 * autopick. in case ppl want to be idle"): a damage boon of her main skill's element (`main`, mainElement) first, then
 * Faster Cast Rate for a caster (not `weapon`), then a skill or passive of another class's, then any other damage, and
 * Teleport last of all, taken only when the hand holds nothing else (HOR-9028: idle players don't want a hero charging
 * about the field, some made motion-sick by it; a hand pick is unchanged); the rarer card among equals, then the bigger
 * number, then the first. Pure, from what the hand shows: the run's log holds the pick as a press of its card, so a
 * replay needs none of this.
 */
export function autoBoonPick(cards: readonly BoonCard[], main: Element | null, weapon = true): number {
  const kindRank = (card: BoonCard) => {
    const { boon } = card;
    if (boon.kind === 'skill' && boon.id === 'teleport') return -1;
    if (boon.kind === 'damage') return boon.element === main ? 3 : 0;
    if (boon.kind === 'fcr') return weapon ? 0 : 2;
    return 1;
  };
  let best = 0;
  for (let i = 1; i < cards.length; i++) {
    const a = cards[i];
    const b = cards[best];
    const by = [kindRank(a) - kindRank(b), RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity], a.value - b.value].find((d) => d !== 0) ?? 0;
    if (by > 0) best = i;
  }
  return best;
}

/** Whether `boon` may be drawn: not banished, a passive's form held where it needs one, and room for any of it. */
function open(state: BoonState, boon: Boon, player?: Pick<Player, 'fcr'>, weapon = true): boolean {
  if (state.banished.includes(boonKey(boon))) return false;
  // A caster is dealt no weapon skill (HOR-8766).
  if (!weapon && boon.kind === 'skill' && WEAPON_BOONS.includes(boon.id)) return false;
  if (boon.kind === 'passive') {
    const needs = NEEDS[boon.id];
    if (needs && !needs.some((id) => (state.held[`skill:${id}`] ?? 0) > 0)) return false;
  }
  return boonValue(state, boon, 'normal', player) > 0;
}

/** One of `weights`' places, drawn by `random`. */
function weighted(weights: readonly number[], random: () => number): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

/**
 * A run level's hand: up to `count` boons, none twice and none banished, each drawn by its kind's weight, then its
 * colour by the run's depth (rarityWeights), its number at that colour. From the run's seeded numbers, as the level-up's
 * cards are (`random`, simRandom by default), so the replay draws the same hand. `weapon`: whether she fights with her
 * weapon (weaponHero); a caster is dealt no WEAPON_BOONS (HOR-8766).
 */
export function rollBoons(state: BoonState, player?: Pick<Player, 'fcr'>, count = 3, random: () => number = simRandom, weapon = true): BoonCard[] {
  const pool = boonPool(state.cls).filter((boon) => open(state, boon, player, weapon));
  const cards: BoonCard[] = [];
  while (cards.length < count && pool.length) {
    const boon = pool.splice(weighted(pool.map((b) => KIND_WEIGHT[b.kind]), random), 1)[0];
    let rarity = BOON_RARITIES[weighted(rarityWeights(state.level), random)];
    // A colour past what's left of it (a skill near D2's 20) gives what's left; no colour gives less than white would.
    const value = boonValue(state, boon, rarity, player);
    if (value <= 0) rarity = 'normal';
    cards.push({ boon, rarity, value: value || boonValue(state, boon, 'normal', player) });
  }
  return cards;
}

/**
 * The card picked: its boon held for the run (added to any of it already held), its hand closed: a boon chest's
 * (`chest`, HOR-8746) or its run level's.
 */
export function pickBoon(state: BoonState, card: BoonCard, chest = false) {
  const key = boonKey(card.boon);
  state.held[key] = (state.held[key] ?? 0) + card.value;
  state.picks.push({ key, rarity: card.rarity, value: card.value });
  closeHand(state, chest);
}

/** A boon chest's card left (HOR-8746): free, no Skip spent. */
export function leaveChestBoon(state: BoonState) {
  closeHand(state, true);
}

/** A hand skipped: its run level passes with no boon. */
export function skipBoons(state: BoonState) {
  state.skips = Math.max(0, state.skips - 1);
  closeHand(state);
}

/** A new hand for the same run level. */
export function rerollBoons(state: BoonState) {
  state.rerolls = Math.max(0, state.rerolls - 1);
}

/** `card`'s boon banished for the rest of the run; the hand is drawn again (rollBoons). */
export function banishBoon(state: BoonState, card: BoonCard) {
  state.banishes = Math.max(0, state.banishes - 1);
  const key = boonKey(card.boon);
  if (!state.banished.includes(key)) state.banished.push(key);
}

function closeHand(state: BoonState, chest = false) {
  if (chest) state.chestOwed = Math.max(0, (state.chestOwed ?? 0) - 1);
  else state.owed = Math.max(0, state.owed - 1);
  charms.delete(state);
}

/** The charm each state wears, made again only once a pick changes it: refreshGear knows a charm by its object. */
const charms = new WeakMap<BoonState, Item | null>();

/** The run's boons as their D2 item lines (`Mod`s): masteries, Enhanced Damage, Faster Cast Rate and oskills. */
export function boonMods(state: BoonState): Mod[] {
  const mods: Mod[] = [];
  for (const [key, value] of Object.entries(state.held)) {
    if (!value) continue;
    const [kind, id] = key.split(':');
    if (kind === 'damage') mods.push({ stat: DAMAGE_STAT[id as Element], value });
    else if (kind === 'fcr') mods.push({ stat: 'fcr', value });
    else if ((kind === 'skill' && Object.hasOwn(ALL_SKILLS, id)) || (kind === 'passive' && Object.hasOwn(CLASS_PASSIVES, id))) mods.push({ stat: `oskill:${id}` as StatId, value });
  }
  return mods;
}

/**
 * The run's boons as one charm of its own, the same object until a pick changes it, null with none: the run wears it
 * beside the Charms window's (Game charmsFor), so the gear's paths give every boon. It's no item of the stash's: nothing
 * banks, and it ends with the run.
 */
export function boonCharm(state: BoonState): Item | null {
  if (charms.has(state)) return charms.get(state)!;
  const mods = boonMods(state);
  const charm: Item | null = mods.length ? { id: 'siege-boons', base: '', type: 'charm', rarity: 'set', name: 'Boons', level: 0, mods } : null;
  charms.set(state, charm);
  return charm;
}

/** The boons as a saved run keeps them: plain data. */
export function saveBoons(state: BoonState): BoonState {
  return JSON.parse(JSON.stringify(state)) as BoonState;
}

/** A saved run's boons put back, as they were. */
export function restoreBoons(saved: BoonState): BoonState {
  return { ...saveBoons(saved) };
}

/**
 * Whether a run's boons are ones its picks can have made (HOR-8622): every boon held the sum of its picks, and nothing
 * held without one; each pick a boon of the hero's pool (boonPool: never the hero's own class's) at no more than its
 * colour's step, more than nothing; a skill at D2's 20 at the most, a passive at its own most, Faster Cast Rate at the class's
 * last breakpoint; the picks and the hands owed no more than the run levels and the boon chests found (HOR-8746); the kills toward the next fewer than it
 * takes; what's banished out of the pool. A saved run's boons came from the client's batches unchecked but for shape, so
 * a batch could hand CONTINUE (and its replay, from the same save) +100,000% fire damage. What the save's ranks allow of
 * Reroll, Skip and Banish, and how many run levels a run's kills can have made, are the server's to hold (siegeCheck.ts
 * savedSiegeFault).
 */
export function boonsFit(state: BoonState): boolean {
  const pool = new Set(boonPool(state.cls).map(boonKey));
  const sums: Record<string, number> = {};
  for (const pick of state.picks) {
    if (!pool.has(pick.key) || !(pick.value > 0)) return false;
    const step = BOON_RARITIES.indexOf(pick.rarity);
    const [kind] = pick.key.split(':');
    const most = kind === 'damage' ? DAMAGE_STEPS[step] : kind === 'skill' ? SKILL_STEPS[step] : kind === 'passive' ? PASSIVE_STEPS[step] : Math.max(...FCR_BREAKPOINTS[state.cls]);
    if (pick.value > most) return false;
    sums[pick.key] = (sums[pick.key] ?? 0) + pick.value;
  }
  const keys = new Set([...Object.keys(sums), ...Object.keys(state.held).filter((k) => state.held[k] !== 0)]);
  for (const key of keys) {
    const held = state.held[key] ?? 0;
    if (Math.abs(held - (sums[key] ?? 0)) > 1e-6) return false;
    const [kind, id] = key.split(':');
    if (kind === 'skill' && held > SKILL_MOST) return false;
    if (kind === 'passive' && held > ((CLASS_PASSIVES as Record<string, { maxLevel: number }>)[id]?.maxLevel ?? 0)) return false;
    if (kind === 'fcr' && held > Math.max(...FCR_BREAKPOINTS[state.cls])) return false;
  }
  // A boon chest's card (HOR-8746) is one pick more than the run levels, and a run finds no more of them than its run
  // levels and one: about one in 20 minutes, against some 12 run levels.
  const found = state.found ?? 0;
  if (found > state.level + 1 || (state.chestOwed ?? 0) > found) return false;
  return state.picks.length + state.owed + (state.chestOwed ?? 0) <= state.level + found && state.kills < runLevelKills(state.level) && state.banished.every((k) => pool.has(k));
}

/**
 * A saved run's boons as a save or a batch holds them (siege.ts readSiegeRun, HOR-8155's CONTINUE), checked for shape,
 * and since HOR-8622 for sense (boonsFit): null where any field isn't what the run writes, or the picks can't have made
 * what it holds. Which boons a hand dealt is the replay's to say, from the run's commands.
 */
export function readBoons(raw: unknown): BoonState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1e6;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e6;
  if (typeof r.cls !== 'string' || !kitFor(r.cls as ClassName)) return null;
  if (![r.level, r.kills, r.owed, r.rerolls, r.skips, r.banishes].every(count)) return null;
  if (![r.found, r.chestOwed].every((v) => v === undefined || count(v))) return null;
  if (typeof r.held !== 'object' || r.held === null || Array.isArray(r.held) || !Object.values(r.held).every(num)) return null;
  if (!Array.isArray(r.banished) || !r.banished.every((k) => typeof k === 'string')) return null;
  const rarities = BOON_RARITIES as readonly unknown[];
  if (!Array.isArray(r.picks) || !r.picks.every((p) => typeof p === 'object' && p !== null && typeof p.key === 'string' && rarities.includes(p.rarity) && num(p.value))) return null;
  const state = saveBoons(r as unknown as BoonState);
  return boonsFit(state) ? state : null;
}
