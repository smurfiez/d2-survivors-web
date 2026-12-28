import { ACT_LENGTH } from './acts/index.ts';
import { DAMAGE_PER_D2 } from './bestiary.ts';
import { DEBUG } from './config.ts';
import type { CatalogAct } from './catalog.ts';
import { LIFE_SCALE } from './life.ts';
import type { Phase } from './acts/types.ts';
import type { Difficulty } from './items.ts';
import type { World } from './types.ts';
import { SimMath } from './simMath.ts';

/**
 * D2's three difficulties (HOR-94). Killing Baal on Normal unlocks Nightmare for that class, and on Nightmare Hell, as
 * a D2 character earns them; the campfire's popup picks one after the hero.
 *
 * Monsters take D2's own Nightmare and Hell numbers (monstats' (N)/(H) columns at their (N)/(H) levels in monlvl.txt,
 * from the catalog) with the same survivor scaling as Normal, softened: D2's jump from Normal assumes a character
 * that carries its levels and skills across, while a run starts at level 1 every time. So a monster keeps its Normal
 * survivor numbers times D2's own Nightmare/Hell-over-Normal ratio for it, raised to the TAKEN power (the share of
 * D2's jump, in log space, a run takes): D2's Andariel has 24× her Normal life on Nightmare and 58× on Hell, here
 * 4.9× and 4.3×; an Act I monster's 30× and 220× become 5.5× and 7.0×, an Act IV one's 9.5× and 46× 3.1× and 4.0×.
 * Their resistances are D2's, and their immunities: 100% resistance or more (most of Hell's monsters have one, a few of
 * Nightmare's), broken only as D2 breaks them (combat.ts resistance, HOR-449).
 */

// One type for the difficulty: items.ts's, whose item levels (dropItemLevel, actBossItemLevel) drops roll at.
export type { Difficulty };
export const DIFFICULTIES: readonly Difficulty[] = ['normal', 'nightmare', 'hell'];

export const DIFFICULTY_NAMES: Record<Difficulty, string> = { normal: 'Normal', nightmare: 'Nightmare', hell: 'Hell' };

/** A line of the difficulty popup's caption, in its colour: gold for a kept hero, white for a fresh start. */
export interface StartLine {
  text: string;
  color: 'gold' | 'white';
}

/**
 * The menu's difficulty popup's caption for `name`'s class (HOR-465, HOR-532): a line for each harder difficulty it has
 * `open`, saying who starts it. The hero who beat the one below (`levelOn`: her level, or null with none) in gold,
 * "Nightmare: your level-48 Sorceress", as D2's character select names a character by its level and class; else, in
 * white, the fresh start, "Hell: a new hero at level 1". Normal never has one, nor a class with Normal alone.
 */
export function snapshotLines(name: string, open: readonly Difficulty[], levelOn: (difficulty: Difficulty) => number | null): StartLine[] {
  return DIFFICULTIES.flatMap((d): StartLine[] => {
    if (d === 'normal' || !open.includes(d)) return [];
    const level = levelOn(d);
    const difficulty = DIFFICULTY_NAMES[d];
    return [level === null ? { text: `${difficulty}: a new hero at level 1`, color: 'white' } : { text: `${difficulty}: your level-${level} ${name}`, color: 'gold' }];
  });
}

/**
 * Under NEW RUN when a hero's saved run is on Nightmare or Hell (HOR-750): a new run there starts as the hero kept for it
 * (HOR-465), from Act I, so NEW RUN isn't taken for reopening the saved run. "As Sorceress, level 62, from Act I".
 */
export function newRunLine(name: string, level: number) {
  return `As ${name}, level ${level}, from Act I`;
}

/**
 * Baal has fallen and the hero as she stood is kept (HOR-532): Baal's screen says so in one line, "Your level-48
 * Sorceress can now enter Nightmare.", as the campfire's start of `next` is hers from now on.
 */
export function keptLine(name: string, level: number, next: Difficulty) {
  return `Your level-${level} ${name} can now enter ${DIFFICULTY_NAMES[next]}.`;
}

/**
 * The one-time notice over Baal's screen the first time a hero is kept (HOR-532, meta.ts Save.keptNoted): where she
 * starts from now on. Its title and one line.
 */
export function keptNote(name: string, level: number, next: Difficulty) {
  return { title: 'Your hero is saved', text: `From the campfire, ${DIFFICULTY_NAMES[next]} now starts as your level-${level} ${name}.` };
}

/**
 * A fresh Nightmare or Hell run with no hero kept for it (HOR-532): one line as it starts, so a level-1 hero there isn't
 * taken for a bug, saying how to bring one. Null on Normal, and for a class with a hero kept for it (`kept`).
 */
export function freshStartLine(difficulty: Difficulty, kept: boolean): string | null {
  if (difficulty === 'normal' || kept) return null;
  const below = difficulty === 'hell' ? 'Nightmare' : 'Normal';
  return `A new hero starts at level 1. Beat Baal on ${below} to carry your hero into ${DIFFICULTY_NAMES[difficulty]}.`;
}

/**
 * The share (as a power, in log space) of D2's Normal → Nightmare/Hell ratio a monster's life, damage and experience
 * take.
 *
 * HOR-530 raised them for the geared veteran (HOR-446's yardstick: Nightmare for a hero with Normal's gear, Hell for
 * one with Nightmare's), now that gear works at any level (HOR-490): with a finished Normal's kit worn from level 1 a
 * fresh Nightmare run had 3.0-4.6 times main's Act I power over threat (the pacing check's P/T) and a fresh Hell one
 * 1.7-5.5 times, and none of 14 died on either. Now life takes 0.5 on Nightmare and 0.36 in Hell, damage 0.75 and
 * 0.5, experience life's, and their monsters hit in full (no monsterHitShare, as a continued run's): Nightmare's bite
 * is mostly its hit, as only a hit ends a run that carries Charsi's revives, and Hell's life stops at 0.36, where its
 * power over threat stays about 1 (at 0.4 it fell to 0.65-0.98, at 0.33 every run lived). See
 * docs/balance/2026-10-18-nm-hell-veteran.md. The notes below are how the shares stood before, at 0.25.
 *
 * - life: 0.25. A run's hero starts each run at level 1 with one skill, whatever she carries, and Hell's Act I monsters
 *   are D2's level 67-69 against Normal's 1-8: 220 times their Normal life, 3.8 times here. HOR-178 tried more, as the
 *   carried hero (carryOver.ts: Normal's gear and Charsi's ranks) dealt 4-5 times a fresh Normal hero's damage a minute
 *   in Act I and 2.3 times in Act IV and every kiting run killed Baal on both difficulties: at 0.33 (Hell's Act I 5.9
 *   times) a Sorceress and an Assassin were still level 1 three minutes into Hell, Fire Bolt and Fire Blast never
 *   killing, and at 0.4 (8.6 times) the Amazon too. That was Hell's fire-immune opening (HOR-359: skills now aim past
 *   immunes and the fire classes start Hell with a second skill). Nightmare stays at 0.25: HOR-358
 *   tried 0.3 (an Act I monster's 30 times 2.8 times here, not 2.3), and it slowed kills without costing a typical
 *   kit more lives a minute, so D2's own levers (MonUMin/MonUMax's packs, random uniques, StaticFieldMin) carry it.
 * - damage: 0.25. It's about D2's own bite of a character's life on the difficulty: a Nightmare Act I monster hits 5.6
 *   times its Normal hit (median), a Hell one 14, at a D2 character with 3.9 and 6.6 times her life at those monster
 *   levels (levels 5 → 37 → 67), 1.4 and 2.1 of the bite where 0.25 gives 1.5 and 1.9; in Act IV (27 → 57 → 84) 1.3
 *   and 1.9, against 1.3 and 1.5. Act bosses take D2's own (actBossHitShare), and the difficulty's ResistPenalty adds to
 *   the elements' (resistPenalty).
 * - xp: life's share (HOR-364). D2's monsters give more experience on Nightmare and Hell than they gain life: Act I's
 *   1.1-3 times as much more (monstats Exp(N)/(H) at their levels: a Hell Fallen gives 965 times its Normal experience
 *   with 658 times its hit points, a Hell Dark Archer 520 times with 198), so a hit point dealt is worth at least its
 *   Normal experience. At 0.12 (HOR-94's) against life's 0.25 a Hell Act I kill was worth twice a Normal one and cost
 *   four or five times its life: a hero levelled at half Normal's pace for the damage she dealt, and one that fell
 *   behind at minutes 3-6, as the act's monsters toughen, sat at level 5-8 for minutes. A hero far ahead still meets
 *   D2's level-difference penalty (experience.ts killExperience), FRESH_HARD_LEAD levels later than on Normal (HOR-483).
 */
// damage since the balance batch (docs/balance/2026-10-18-balance-batch.md): 0.2 on Nightmare and 0.15 on Hell, from
// HOR-530's 0.75 and 0.5. D2's Damage Reduced, physical only and within 50% (HOR-747), and the passives on D2's curves
// (HOR-745) halved what a fresh kit's defences took off a hit (her mitigation 1.9-3.0 to 1.0-1.5), and at HOR-530's
// shares 36-57% of the fresh Nightmare and Hell runs died, power over threat 0.4-0.9. Nightmare's at Hell's shape: at
// 0.35 its Act IV's Bone Spirits hit harder than Hell's did at 0.15, and 6 of 14 runs died there.
export const TAKEN = { life: { nightmare: 0.5, hell: 0.36 }, damage: { nightmare: 0.5, hell: 0.35 }, xp: { nightmare: 0.5, hell: 0.36 } };

/**
 * TAKEN's shares for a run continued past Baal (HOR-375, HOR-383, HOR-394). TAKEN softens D2's jump because a fresh
 * run's hero starts at level 1; a continued one comes in with the hero that beat the difficulty below, as D2's
 * character does. Softened, the field fell away under her: a continued Nightmare's Act I had about a quarter of the life
 * of the Normal Act V she had just cleared (D2's is twice as tough), and she went through Nightmare and Hell at 500-750
 * kills a minute, losing 0.00-0.04 lives a minute, every act boss down in 3-12 s, levels 71 to 75 (HOR-383).
 *
 * - life: D2's jump in full on Nightmare, so its Act I is about twice the Normal Act V she left, as in D2 (monstats:
 *   the median Act I monster has 512 hit points on Nightmare against Normal Act V's 234). Hell's at 0.9 of it: she
 *   came into Hell short of D2's Hell character (HOR-383, measured with the 18-level experience lead HOR-450 took
 *   away), and its full jump (172 times Act I's Normal life) would stall her.
 * - damage: D2's jump in full, and without monsterHitShare (hitShare): that share stands in for the Vitality a fresh
 *   hero hasn't got, and a continued one has her levels' stat points and gear. The balance batch tried half of it and
 *   0.6 (with D2's Damage Reduced and passives, HOR-745 and HOR-747, at the full jump 64% of continued runs died, at
 *   0.6 29%: docs/balance/2026-10-18-balance-batch.md), then put it back in full on the user's harder goal (18 Oct:
 *   players found it far too easy, and most builds could AFK).
 * - xp: D2's in full, with D2's level-difference penalty at the area's own level on the difficulty (experience.ts
 *   experienceLevel): she levels where D2's character would (HOR-450: no lead), up through the 80s and 90s
 *   that ExpRatio slows.
 */
export const CONTINUED_TAKEN = { life: { nightmare: 1, hell: 0.9 }, damage: 1, xp: { nightmare: 1, hell: 1 } };

/** The shares of D2's jump a monster takes on `d`: TAKEN's, or CONTINUED_TAKEN's in a run continued past Baal. */
export function takenShares(d: Exclude<Difficulty, 'normal'>, continued: boolean) {
  const t = continued ? CONTINUED_TAKEN : TAKEN;
  return { life: t.life[d], damage: continued ? CONTINUED_TAKEN.damage : TAKEN.damage[d], xp: t.xp[d] };
}

/**
 * A continued run's act bosses (HOR-383). Boss-sizing (enemies.ts ACT_BOSS_LIFE) sizes one for a fresh run's hero of its
 * act; a continued hero meets it with a full build, 10-30 levels up, and with D2's own jump alone every act boss of a
 * continued Nightmare and Hell fell in 7-37 s. It comes with `life` times its life and its doom (stage.ts) waits
 * `grace` seconds longer, so the life isn't ebbed away before the hero has fought it.
 */
export const CONTINUED_BOSS = { life: 4, grace: 30 };

/**
 * A fresh Nightmare or Hell run's act bosses (HOR-530): its hero comes in with her kit, which works at any level
 * (HOR-490), so they come with `life` times their life, as a continued run's do with CONTINUED_BOSS's. With TAKEN's
 * shares alone they fell in 11-31 s (the median, by act), at 3 times in 16-77 s.
 */
export const FRESH_HARD_BOSS = { life: 3 };

/** Whether the run has gone on past Baal into this difficulty (HOR-375): its hero is the one that beat the one below. */
export const continuedRun = (world: Pick<World, 'pastBaal'>) => (world.pastBaal ?? 0) > 0;

interface DifficultyDef {
  /** Gold piles are this much bigger (D2's gold drops grow with monster level). */
  gold: number;
  /**
   * Charsi's stock's level (Item.level, which her ask goes by) runs this many minutes ahead of the run minute it's rolled
   * for (meta.ts rollStock). A drop's was the world's minute this far ahead too, until HOR-3051 priced it by where it
   * dropped (items.ts priceLevel); her stock keeps this, so what she asks stays as it was.
   */
  priceMinutes: number;
  /**
   * monumod.txt's constants: champions get +200/150/100% life, uniques +300/200/100%, uniques' minions +100/75/50%
   * on Normal/Nightmare/Hell. The game's elite life multipliers are Normal's; these scale them like D2's.
   */
  championLife: number;
  uniqueLife: number;
  minionLife: number;
  /** Champion flavours D2 rolls, by weight (CHAMPIONS). */
  champions: [string, number][];
  /**
   * The act boss's doom (stage.ts, HOR-75): it fights at full strength this long, and has ebbed away by `doomEnd`
   * whatever hits it. A little longer on the harder difficulties, where a strong build still has it down first. 30 s
   * later since its boss meets the hero's level (HOR-456): its fights run 30-90 s, and the doom is the backstop for a
   * weak build past them, not the end of a fight in band.
   */
  doomGrace: number;
  doomEnd: number;
  /**
   * difficultylevels.txt's MonsterColdDivisor (1, 2, 4): a chill on a monster, the hero's or her summons', lasts its
   * length over this (chillLength). D2's divisors shorten what is done to monsters, not to her (HOR-448): D2MOO
   * SUnitDmg.cpp SUNITDMG_ApplyColdState divides the cold length only when the defender is a UNIT_MONSTER, so a
   * monster's chill on the hero lasts in full on every difficulty (playerAfflictions.ts).
   */
  coldDivisor: number;
  /** Its MonsterFreezeDivisor (1, 2, 4): a freeze on a monster, likewise (SUNITDMG_ApplyFreezeState's monster branch). */
  freezeDivisor: number;
  /**
   * Its AiCurseDivisor (1, 2, 4): the curses that take over a monster's mind (Terror, Dim Vision, Confuse, Attract, and
   * gear's Hit Blinds Target, D2's Dim Vision) last their length over this (D2MOO SkillNec.cpp SKILLS_SrvDo030_Curse for
   * Dim Vision and Terror, SrvDo061 Confuse, SrvDo059 Attract). Its other curses, and monsters' on the hero, don't.
   */
  curseDivisor: number;
  /**
   * Its ResistPenalty (0, -40, -100): the hero's fire, cold, lightning and poison resistances on the difficulty, before
   * D2's caps (combat.ts resisted). A hero with none takes 1.4 times a Nightmare fire bolt and twice a Hell one. Her Life
   * Stolen goes by its LifeStealDivisor (strikes.ts stolen).
   */
  resistPenalty: number;
  /**
   * Its MonsterSkillBonus (0, 3, 7): monsters cast their skills this many levels up, so a missile that carries its
   * skill's own damage rather than its monster's (an Oblivion Knight's Bone Spirit) deals that level's (bestiary.ts).
   */
  monsterSkillBonus: number;
  /**
   * Random mods a super unique gains on the difficulty, on top of its superuniques.txt ones: one on Nightmare, two in
   * Hell, as D2 rolls them (a Hell Pindleskin is more than Fire Enchanted and Extra Fast). Also for the acts' scripted
   * uniques (Blood Raven, Izual).
   */
  extraMods: number;
  /** Its StaticFieldMin (0, 33, 50): Static Field takes a monster down to no less than this share of its life. */
  staticFieldMin: number;
  /**
   * Its MonsterCEDamagePercent (50, 35, 20): a Fire Enchanted unique's death blast deals 60-100% of this share of its
   * life, as physical damage and again as fire (combat.ts fireBlast, HOR-1164).
   */
  corpseBlast: number;
}

/**
 * monumod.txt's cpick, cpick (N) and cpick (H): 1 each for Champion, Ghostly, Fanatic, Possessed and Berserker, so a
 * champion pack is each one time in five on every difficulty (D2MOO MonsterUnique.cpp sub_6FC6E940, HOR-455).
 */
const CHAMPIONS: [string, number][] = [
  ['champion', 0.2],
  ['ghostly', 0.2],
  ['fanatic', 0.2],
  ['possessed', 0.2],
  ['berserker', 0.2],
];

export const DIFFICULTY: Record<Difficulty, DifficultyDef> = {
  normal: {
    gold: 1,
    priceMinutes: 0,
    championLife: 1,
    uniqueLife: 1,
    minionLife: 1,
    champions: CHAMPIONS,
    doomGrace: 90,
    doomEnd: 170,
    coldDivisor: 1,
    freezeDivisor: 1,
    curseDivisor: 1,
    resistPenalty: 0,
    monsterSkillBonus: 0,
    extraMods: 0,
    staticFieldMin: 0,
    corpseBlast: 0.5,
  },
  nightmare: {
    gold: 2,
    priceMinutes: 6,
    championLife: 2.5 / 3,
    uniqueLife: 3 / 4,
    minionLife: 1.75 / 2,
    champions: CHAMPIONS,
    doomGrace: 95,
    doomEnd: 180,
    coldDivisor: 2,
    freezeDivisor: 2,
    curseDivisor: 2,
    resistPenalty: -40,
    monsterSkillBonus: 3,
    extraMods: 1,
    staticFieldMin: 0.33,
    corpseBlast: 0.35,
  },
  hell: {
    gold: 3,
    priceMinutes: 12,
    championLife: 2 / 3,
    uniqueLife: 2 / 4,
    minionLife: 1.5 / 2,
    champions: CHAMPIONS,
    doomGrace: 100,
    doomEnd: 190,
    coldDivisor: 4,
    freezeDivisor: 4,
    curseDivisor: 4,
    resistPenalty: -100,
    monsterSkillBonus: 7,
    extraMods: 2,
    staticFieldMin: 0.5,
    corpseBlast: 0.2,
  },
};

/** Seconds a chill of `seconds` holds a monster on the difficulty: half on Nightmare, a quarter in Hell (HOR-448). */
export const chillLength = (difficulty: Difficulty, seconds: number) => seconds / DIFFICULTY[difficulty].coldDivisor;
/** Seconds a freeze of `seconds` holds a monster on the difficulty, likewise (HOR-448). */
export const freezeLength = (difficulty: Difficulty, seconds: number) => seconds / DIFFICULTY[difficulty].freezeDivisor;
/** Seconds Terror, Dim Vision, Confuse or Attract of `seconds` holds a monster on the difficulty, likewise (HOR-448). */
export const aiCurseLength = (difficulty: Difficulty, seconds: number) => seconds / DIFFICULTY[difficulty].curseDivisor;

// The rules below came in on Normal (HOR-140, HOR-144, HOR-151, HOR-170) and hold on every difficulty since HOR-178:
// the D2 they stand on is the same on all three. levels.txt's MonDen is one number for Normal, Nightmare and Hell in
// every area (520 in the Blood Moor, 680 in the Catacombs, 880 in the desert, 800 from the Outer Steppes to the Chaos
// Sanctuary); the act bosses wait in the same lairs; each area's monster level carries the climb from act to act on
// Nightmare (36 to 66) and Hell (67 to 85) as on Normal (1 to 43). Without them a Nightmare run's field filled by the
// run's clock (Act III opened at about 200 monsters, five or six more a second), each act's monsters toughened by it on top of D2's
// own climb (eight times Act I's by Act IV), and Nightmare's and Hell's monsters hit for all of their D2 damage where
// Normal's hit for a share.

/**
 * The seconds the monsters' density and toughness would follow run on through the acts: the acts' own clocks end to
 * end, each act ACT_LENGTH long, so the minutes an act boss takes and the trip to the next act add nothing (HOR-140).
 * The field (densityClock) and the horde's `/players` (playersAt) go by the act's own clock; an act boss's toughness
 * goes by this.
 */
export function monsterClock(world: World) {
  return world.act * ACT_LENGTH + actTime(world);
}

/**
 * D2's `/players` by the act's clock (HOR-453, the pace review's decision 4): 1 as each act opens, a step every sixth
 * of the act (a minute), MAX_PLAYERS for its last minute and while its boss is fought. It replaced the act's toughening
 * (life × 1 + act seconds / 200, ×2.8 by its sixth minute, its life alone), a survivors ramp: D2's own knob for more
 * monsters' worth in a game is the player count, and each act now opens soft and ends hard, the genre's sawtooth. An
 * act boss keeps its own rule (enemies.ts actBossScale). The drop breakpoints at 3, 5 and 7 are the opt-in slider's,
 * not this.
 *
 * It tops out at 6, not D2's 8 (docs/balance/2026-10-17-players.md): on the phase-2 branch, 8 took Act I's kills to 157
 * a minute (the base: 174) and killed 48% of the runs with gear (the base: 29-38%); 6 keeps the base's Act I (171), 33%
 * of runs die, and Acts II-V kill 295-434 a minute.
 *
 * Normal tops out at NORMAL_MAX_PLAYERS since phase-2's re-scope (docs/balance/2026-10-17-phase-2-rescope.md): a life
 * of ×2.5 by the act's end, near the ×2.8 of the ramp it replaced, as Normal is the newcomer's and keeps live's fresh
 * numbers (HOR-446, 17 Oct). Nightmare and Hell, and every run continued past Baal, keep MAX_PLAYERS.
 */
export const MAX_PLAYERS = 6;
export const NORMAL_MAX_PLAYERS = 4;
/**
 * D2's /players 8, D2's top (its tables stop there), from each act's first second for a run continued past Baal and a
 * Terror tier, whose hero killed Baal (HOR-928, decided 19 Oct for the user's AFK gate: option 1 with the bot's
 * continued limit raised): at the act's own ramp from /players 1, about half the heroes standing still in a continued
 * Nightmare's Act I lived past 1:30, and none in Hell's. At 8 throughout, the medians fell to 1:07 and 0:54, D2's own
 * knob rather than a rule for standing still. The kiting bot dies more (79% of continued runs): it plays worse than a
 * person, and its death rates are a floor, not the target. A Terror tier plays at its own top past that.
 */
export const CONTINUED_PLAYERS = 8;
export function playersAt(world: Pick<World, 'difficulty' | 'time' | 'actStart' | 'terror' | 'pastBaal'>) {
  if (world.terror) return Math.max(CONTINUED_PLAYERS, tierPlayersTop(world.terror.tier));
  if (continuedRun(world)) return CONTINUED_PLAYERS;
  const top = world.difficulty === 'normal' ? NORMAL_MAX_PLAYERS : MAX_PLAYERS;
  return Math.min(top, 1 + Math.floor((actTime(world) * top) / ACT_LENGTH));
}

/** D2's own top, /players 8: its tables (gnHpBonusTable, the damage and experience bonuses) stop there. */
export const D2_MAX_PLAYERS = 8;
/** The tier from which /players climbs past 8, one a tier (HOR-1140; the spec's teeth 3 had it from tier 11). */
export const PAST_8_FROM = 2;

/**
 * A Terror tier's /players top (HOR-547, HOR-531's spec §2.1, "the teeth"): D2's 8 at tier 1, a continued run's, and
 * one more a tier from tier 2 (9 at 2, 17 at 10, 18 at 11), D2's ×(n+1)/2 life and +6.25% damage a player read past
 * its table, as monlvl.txt is past 99. The spec had tiers 1-10 at 8 and the climb from tier 11 (HOR-1140): over tiers
 * 1-10 the monsters gained only monlvl's +17% life and +9% damage while the hero grew from her chests, and players found
 * tier 10 on easy. The climb now starts at tier 2, one rule for every tier, so tier 11 is one step past tier 10 as tier
 * 10 is past 9. playersAt plays it from the act's first second, never under CONTINUED_PLAYERS.
 */
export function tierPlayersTop(tier: number) {
  return D2_MAX_PLAYERS + Math.max(0, tier - PAST_8_FROM + 1);
}

/** The tier past which a tier's act boss counts players of his own (HOR-8136): terrorWaves.ts DEEP_FROM's. */
export const BOSS_PLAYERS_FROM = 100;
/** The players a tier's act boss adds a tier past BOSS_PLAYERS_FROM, beyond the tier's one (HOR-8136). */
export const BOSS_PLAYERS_PAST = 7;

/**
 * A Terror tier's act boss's /players for his life (HOR-8136): the tier's top, and past tier 100 BOSS_PLAYERS_PAST more
 * a tier, so his life climbs by D2's ×(n+1)/2 eight players a tier where his horde's climbs one. Up to tier 100 he
 * counts the tier's. His level (terror.ts tierBossLevel, the tier's + 3) was no lever there: past monlvl.txt's 99 a
 * level adds a step of life, 0.65% of a tier-100 monster's and 0.13% of a tier-700's, so he stood at 9-31 of his
 * horde's monsters' life (0.1-0.5% of the tier's) and fell in 1-16 s to every hero, the mid ones at their wall too
 * (docs/balance/2026-11-17-terror-d2a-bosses.md). Past 100 it is ×4.4 his old life at tier 200, ×5.5 at 300, ×6.5 at
 * 500 and ×6.9 at 700: a 14-31 s fight for the strong heroes at the tiers they clear with +1 or +2, 18-31 s for a mid
 * one at its wall, and no death to him in 217 measured fights. His damage keeps the tier's players (playersAt): only
 * his life takes these.
 */
export function tierBossPlayers(tier: number) {
  return tierPlayersTop(tier) + BOSS_PLAYERS_PAST * Math.max(0, tier - BOSS_PLAYERS_FROM);
}

/**
 * A monster's life and its experience at `players`: D2's gnHpBonusTable, +50% a player past the first (×1 at 1, ×4.5 at
 * 8; D2MOO Monster.cpp MONSTER_GetHpBonus and MONSTER_GetExperienceBonus).
 */
export const playersLife = (players: number) => (players + 1) / 2;
/**
 * And its experience: D2's table, up to /players 8. A Terror tier's players past 8 (HOR-547) bring life and damage
 * only, no more experience, as they bring no more drops (the spec: "no extra drops"); its affixes pay instead.
 */
export const playersExperience = (players: number) => playersLife(Math.min(players, D2_MAX_PLAYERS));

/**
 * A monster's damage at `players`: on Nightmare and Hell only, +8/128 (6.25%) a player past the first, +43.75% at 8
 * (D2MOO MonsterMode.cpp's table 0, 0, 8, … 56 in 128ths). D2 adds the same to its attack rating, as this game's does
 * up to D2's 8 (defense.ts monsterAttackRating, HOR-5089).
 */
export const playersDamage = (difficulty: Difficulty, players: number) => (difficulty === 'normal' ? 1 : 1 + (8 * (players - 1)) / 128);

/**
 * The seconds the field's density (stage.ts) goes by: the act's own clock alone (HOR-170), as playersAt is. D2's areas
 * are about as crowded in Act IV as in Act I (levels.txt MonDen, the same on every difficulty), its monster levels
 * carrying the climb. Run on through the acts, the field opened Act III at 181 monsters with five more a second, and
 * the Chaos Sanctuary's filled to the 450 cap with Oblivion Knights, which keep their distance and so outlive the rest.
 * Since HOR-454 the run's clock comes in by the act: each act's floor opens thicker than the last's (field.ts FLOORS).
 */
export function densityClock(world: World) {
  return actTime(world);
}

const actTime = (world: Pick<World, 'time' | 'actStart'>) => Math.min(Math.max(0, world.time - world.actStart), ACT_LENGTH);

/**
 * The life a D2 character's Vitality points add by a level, averaged over the seven classes from charstats.txt: Vitality
 * + hpadd at level 1 (40 to 55, 50 on average), then two of each level's five stat points in Vitality (LifePerVitality
 * 2 to 4, 2.7 on average). Her LifePerLevel (1 to 2) the hero gains herself (life.ts, HOR-151).
 */
const D2_LIFE_AT_1 = 50;
const D2_VITALITY_LIFE_PER_LEVEL = 2 * 2.7;
const d2VitalityLife = (level: number) => D2_LIFE_AT_1 + D2_VITALITY_LIFE_PER_LEVEL * (level - 1);
/** The monster level Normal's numbers are set at: Act I's deepest (the Catacombs' are 9 to 11). */
const HIT_SHARE_FROM = 10;

/**
 * The share of its hit a monster of monstats (Normal) `level` deals (HOR-140, retuned in HOR-151). A D2 character
 * meets each act's monsters with the life she has grown to by their level: her class's LifePerLevel, which the hero
 * here gains too (life.ts), and the Vitality she puts most of her stat points in. A run hands out no stat points until
 * the build is full (HOR-120's attribute picks), so a monster's D2 hit, survivor-scaled like Act I's, would take an
 * ever bigger bite. Past Act I's levels it hits in proportion to the life a D2 character's Vitality gives at Act I's
 * level over at its own: about 80% at Act II's start (level 14), 60% at its tombs (21), 50-55% in Act III (24-27), 40%
 * in the Worldstone Keep (39).
 *
 * Normal's alone since HOR-530: on Nightmare and Hell a monster hits in full, fresh run or continued. The share stood in
 * for the Vitality a fresh Normal hero hasn't got; one who starts Nightmare or Hell brings her gear, which works at any
 * level (HOR-490), and with the share her monsters' hits fell to 40-55% from Act III on while she outlevelled them.
 */
export function monsterHitShare(level: number) {
  if (level <= HIT_SHARE_FROM) return 1;
  return d2VitalityLife(HIT_SHARE_FROM) / d2VitalityLife(level);
}

/**
 * How much of monsterHitShare's cut a monster on Normal still takes (HOR-457, the pace review's decision 7): 1 is
 * HOR-151's share in full, 0 D2's hit in full, the share raised to this power between. Taken from 1 in measured steps,
 * the pacing check's 21 fresh runs at each (docs/balance/2026-10-17-monster-hits.md): the field's hit grows from Act I
 * to Act V 1.6 times on main, 2.6 at 0.5, 2.8 at 0.4, 3.2 at 0.25 and 4.4 at 0. Every step lost 8-9 runs of 21 against
 * main's 2, nearly all in Act IV to Oblivion Knights' Bone Spirits and Pit Lords' Infernos; at 0 Acts IV and V cost
 * 0.76 and 0.72 lives a minute (0.25: 0.44 and 0.23), so 0.25 is where D2's hit stopped short.
 *
 * Back at 1 since phase-2's re-scope (docs/balance/2026-10-17-phase-2-rescope.md): Normal is the newcomer's, and its
 * guard rail is live's fresh arm (HOR-446, 17 Oct). On phase-2 with the thicker field (HOR-454) and the swarm (HOR-458)
 * 0.25 lost 15 of 21 fresh runs against main's 3. D2's growing hit stays where the veteran meets it: a run continued
 * past Baal takes D2's hit in full.
 *
 * The balance batch tried 0.5 and 1.5 (docs/balance/2026-10-18-balance-batch.md): at 0.5, 24 of 42 fresh runs died
 * against 9 of 21 at 1, and no more of those who stood still in Act V; it stays at 1.
 */
export const HIT_SHARE_KEPT = 1;

/**
 * The share of its hit a monster of monstats (Normal) `level` deals on `d` (HOR-457). D2's monsters hit for monlvl.txt's
 * damage at their level times their monstats percentages, in full; the share stood in for the Vitality a fresh hero
 * lacked, back when she levelled 18 ahead of D2's character (HOR-450 took that lead away), and now that she levels
 * where D2's would her life is about a D2 character's at her level (life.ts and her gear's +Life).
 * - Normal: HIT_SHARE_KEPT's power of the share.
 * - A run continued past Baal: D2's hit in full (HOR-383), its Secret Cow Level's herd too.
 * - Fresh Nightmare and Hell: D2's hit in full too since HOR-530 (monsterHitShare is Normal's alone): their hero
 *   brings her kit, which works at any level (HOR-490).
 */
export function hitShare(d: Difficulty, continued: boolean, level: number) {
  if (continued || d !== 'normal') return 1;
  return SimMath.pow(monsterHitShare(level), HIT_SHARE_KEPT);
}

/** charstats.txt's LifePerLevel averaged over the seven classes (4 to 8 fourths, 1.7 a level). */
const D2_LIFE_PER_LEVEL = 1.7;
/** A D2 character's life at `level`: her LifePerLevel, and two of each level's stat points in Vitality. */
const d2Life = (level: number) => d2VitalityLife(level) + D2_LIFE_PER_LEVEL * Math.max(0, level - 1);

/**
 * The share of its hit an act boss deals (HOR-170). The horde hits for DAMAGE_PER_D2 times D2's (bestiary.ts); an act
 * boss takes D2's own share of the hero's life instead: its D2 hit over a D2 character's life at its level, times the
 * hero's at its Normal `level` (LIFE_SCALE times a D2 character's without the Vitality, life.ts). On Normal about a
 * third of its survivor hit, a fifth by Baal's: Andariel's spray poisons for 32-64 256ths a frame, 4.7 life a second
 * to a D2 character's 128 at level 12, and here 5 a second to the hero's 137. In full, her poison took three times
 * D2's share, Paladins dying to it most.
 *
 * On Nightmare and Hell (HOR-178) it's D2's share there: its D2 hit on the difficulty (its Normal one times
 * `damageGain` to the power 1 / TAKEN.damage, bestiary.ts gain) over a D2 character's life at its level there
 * (`hardLevel`, monstats Level(N)/(H)), while the hero meets it at the run level she meets it at on Normal. Its
 * survivor hit already carries `damageGain` (enemies.ts might), which the share leaves out. D2's share of a
 * character's life a hit is 0.7-2.1 times Normal's on Nightmare (Mephisto, level 26 to 59, hits for 1.5 times his
 * Normal damage; Andariel, 12 to 49, for 6.5) and 1.0-3.1 times on Hell, where TAKEN alone gave 1.1-1.6 and 1.3-1.9.
 */
export function actBossHitShare(level: number, hardLevel = level, damageGain = 1, damageShare = TAKEN.damage.nightmare) {
  const heroLife = LIFE_SCALE * (D2_LIFE_AT_1 + D2_LIFE_PER_LEVEL * Math.max(0, level - 1));
  const d2Hit = SimMath.pow(damageGain, 1 / damageShare);
  return ((heroLife / d2Life(hardLevel)) * d2Hit) / damageGain / DAMAGE_PER_D2;
}

/** The next difficulty up, or null past Hell. */
export function nextDifficulty(d: Difficulty): Difficulty | null {
  return DIFFICULTIES[DIFFICULTIES.indexOf(d) + 1] ?? null;
}

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value);
}

/** Every difficulty up to and including `highest`. */
export function difficultiesUpTo(highest: Difficulty): Difficulty[] {
  return DIFFICULTIES.slice(0, DIFFICULTIES.indexOf(highest) + 1);
}

/**
 * Dev: ?difficulty=nightmare (or 1, hell, 2) starts runs on that difficulty, unlocked or not: `asked`, config.ts
 * DEBUG.difficulty, read only where the page reads the dev knobs and never on an online page (HOR-8172).
 */
export function debugDifficulty(asked: string | null = DEBUG.difficulty): Difficulty | null {
  const value = asked?.toLowerCase();
  if (!value) return null;
  if (isDifficulty(value)) return value;
  return DIFFICULTIES[Number(value)] ?? null;
}

const swapped = new Map<Phase, Phase['monsters']>();

/**
 * Monsters a phase gains at most on Nightmare and Hell: D2's nmon lists hold up to ten kinds an area, and Act V's areas
 * go by in twenty seconds each, so all of them would load two or three rosters' worth of art at once.
 */
const MAX_ADDED = 2;
const ADDED_WEIGHT = 0.5;

/**
 * A phase's monsters on `difficulty`. On Nightmare and Hell, LoD swaps some areas' monsters (levels.txt's nmon
 * columns: only Act V's differ). In the area the phase's zone names, a monster D2 drops there gives way to its kind's
 * Nightmare/Hell variant (a Defiled Warrior to a Prowling Dead's next), or goes if its kind has none; a phase that is
 * mostly the area's own roster also gains the first MAX_ADDED kinds D2 adds there. A phase that isn't (Baal's waves
 * in the Throne), acts whose areas list the same monsters, and phases without a matching zone stay as they are.
 */
export function phaseMonsters(phase: Phase, act: CatalogAct | undefined, difficulty: Difficulty): Phase['monsters'] {
  if (difficulty === 'normal' || !act?.areas || !phase.zone) return phase.monsters;
  let monsters = swapped.get(phase);
  if (monsters) return monsters;
  // By the area's name, "The" or not, or its first level's (a "Worldstone Keep" phase is Worldstone Keep Level 1).
  const plain = (name: string) => name.toLowerCase().replace(/^the /, '');
  const zone = plain(phase.zone);
  const area = act.areas.find((a) => plain(a.name) === zone) ?? act.areas.find((a) => plain(a.name).startsWith(zone));
  monsters = phase.monsters;
  if (area) {
    const idOf = (m: Phase['monsters'][number]) => (typeof m === 'string' ? m : m.id);
    const baseOf = (id: string) => act.monsters.find((entry) => entry.variants.includes(id))?.base;
    const dropped = new Set(area.mon.filter((id) => !area.nmon.includes(id)));
    const fresh = area.nmon.filter((id) => !area.mon.includes(id));
    const swapIn = (m: Phase['monsters'][number]): Phase['monsters'] => {
      const id = idOf(m);
      if (!dropped.has(id)) return [m];
      const variant = fresh.find((other) => baseOf(other) === baseOf(id));
      if (!variant) return [];
      return [typeof m === 'string' ? variant : { ...m, id: variant }];
    };
    const own = phase.monsters.filter((m) => area.mon.includes(idOf(m))).length;
    const kept = phase.monsters.flatMap(swapIn);
    const present = new Set(kept.map(idOf));
    const added =
      own * 2 >= phase.monsters.length ? fresh.filter((id) => !present.has(id)).slice(0, MAX_ADDED).map((id) => ({ id, weight: ADDED_WEIGHT })) : [];
    if (kept.length + added.length) monsters = [...kept, ...added];
  }
  swapped.set(phase, monsters);
  return monsters;
}
