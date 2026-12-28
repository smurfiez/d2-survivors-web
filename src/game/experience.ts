import { ACT_LENGTH } from './acts/index.ts';
import { MAX_LEVEL } from './config.ts';
import { continuedRun, type Difficulty } from './difficulty.ts';
import { actBossItemLevel, itemLevelAt } from './items.ts';
import { tierBossLevel } from './terror.ts';
import type { Enemy, Player, World } from './types.ts';
import { SimMath } from './simMath.ts';

// Past level 25 each level also costs 10% more than the last (HOR-117): without it, chests and a clearing build ran the
// character past D2's 99 and filled the build by Act III. Unchanged through 25, so the early levels keep their pace.
//
// And from level 90 each level costs LATE_STEP more again, compounding (the user, 19 Oct, HOR-951): D2's shape alone put
// a strong build at 99 in about 5-6 hours, 91 to 99 in under 3 hours of Terror. ×1.1 at 90, ×1.77 at 95, ×2.36 at 98:
// a step, not a wall (a flat ×20 from 95 was looked at and found far too much).
export const LATE_FROM = 90;
export const LATE_STEP = 1.1;
export const xpForLevel = (level: number) =>
  Math.round((5 + 4 * SimMath.pow(level - 1, 1.35)) * SimMath.pow(1.1, Math.max(0, level - 25)) * SimMath.pow(LATE_STEP, Math.max(0, level - LATE_FROM + 1)));

/**
 * The experience a hero gains of `raw` picked up (HOR-1019): her gear's +% to Experience Gained (Ondal's Wisdom's 5)
 * beside the Experience Shrine's bonus (`shrine`, its multiplier: 1.5 while it lasts). D2's are one stat,
 * item_addexperience (itemstatcost.txt ID 85), which the shrine's state sets too (D2MOO ObjMode.cpp's shrine table:
 * STAT_ITEM_ADDEXPERIENCE, shrines.txt's Arg0 50), so they add up: +55% with both, never 1.5 × 1.05. D2 adds it to a
 * kill's experience after the level penalty and ExpRatio (SUnitDmg.cpp), a share that comes to the same before them.
 */
export function experienceGained(raw: number, shrine: number, player: Pick<Player, 'addExperience'>) {
  return raw * (shrine + (player.addExperience ?? 0) / 100);
}

/**
 * `raw` experience for a hero of `level` holding `xp` towards the next; returns where she ends up, and `levelUp` runs
 * for each level she gains, with the new level. D2's cap: at MAX_LEVEL experience and level-ups stop, and the bar
 * stays full. From level 70 D2's ExpRatio cuts every gain (HOR-126; kills are already cut for the level difference,
 * killExperience). A gain that spans levels is cut level by level, as D2's kills one at a time would be: a big gem's
 * worth doesn't cross 70 at full value.
 */
export function gainExperience(level: number, xp: number, raw: number, levelUp: (level: number) => void) {
  while (raw > 0 && level < MAX_LEVEL) {
    const ratio = expRatio(level);
    const need = Math.max(0, xpForLevel(level) - xp);
    if (raw * ratio < need) {
      xp += raw * ratio;
      break;
    }
    raw -= need / ratio;
    xp = 0;
    level++;
    levelUp(level);
  }
  if (level >= MAX_LEVEL) xp = xpForLevel(level);
  return { level, xp };
}

/**
 * D2's two brakes on a character who out-levels what she kills (HOR-126), read from the 1.14 install:
 *
 * - experience.txt ExpRatio: from level 70, every experience gain is cut to ExpRatio/1024 of itself, 976 at 70 down to
 *   5 at 99 (1024 below 70).
 * - The level-difference penalty, a table in Game.exe 1.14 (11 entries in 256ths: 256 up to 5 levels over, then 207,
 *   159, 110, 61 and 13; the Arreat Summit's 81/62/43/24/5%): a kill is worth that share of its experience when the
 *   character is 6, 7, 8, 9 or 10+ levels above the monster.
 *
 * - And the other way (HOR-546), for a monster above the character, the same function's other branch (D2MOO
 *   SUNITDMG_ComputeExperienceGain, the same in 1.14's Game.exe, whose second table sits beside the first): under level
 *   25, all of a kill up to 5 levels below the monster, then 225, 174, 92, 38 and 5 in 256ths (88/68/36/15/2%) at 6,
 *   7, 8, 9 and 10+ below; from level 25, charLevel/monsterLevel of it, however few levels below. The Arreat Summit's
 *   "more than 5 levels above" is the under-25 table's. It used to be left out here for a run's level-1 start, but
 *   the table spares the first 5 levels, so only what stands 6 or more above a young hero is cut.
 */

/** experience.txt ExpRatio for levels 70–99, in 1024ths. */
const EXP_RATIO = [976, 928, 880, 832, 784, 736, 688, 640, 592, 544, 496, 448, 400, 352, 304, 256, 192, 144, 108, 81, 61, 46, 35, 26, 20, 15, 11, 8, 6, 5];
const EXP_RATIO_FROM = 70;

/** Game.exe 1.14's level-difference table past the 5 free levels: 6, 7, 8, 9 and 10+ levels above, in 256ths. */
const LEVEL_DIFFERENCE = [207, 159, 110, 61, 13];
const FREE_LEVELS = 5;
/** Game.exe 1.14's table for a character under ABOVE_RATIO_FROM 6, 7, 8, 9 and 10+ levels below the monster, in 256ths. */
const LEVEL_DIFFERENCE_BELOW = [225, 174, 92, 38, 5];
/** From this level a kill of a monster above her is worth her level over its (Game.exe 1.14: cmp clvl, 25). */
export const ABOVE_RATIO_FROM = 25;

/**
 * D2's elite levels, on every difficulty (hard-coded in the game, in no .txt file; the Arreat Summit's monster bonuses):
 * a champion stands 2 levels above the monster it is, a unique (a super unique too) and its minions 3. An act boss has
 * its own level (monstats.txt Level, Level(N), Level(H)) and none of these. Its drops go by the same level, for their
 * item level and their treasure class upgrade (HOR-262, pickups.ts dropItem).
 */
export const ELITE_LEVELS = { champion: 2, unique: 3 } as const;

/**
 * D2R 2.5's Terror Zones (HOR-456, the pace review's decision 6): a terrorized unique stands at the character's level
 * + 5, never below its own, and at most 48 on Normal, 74 on Nightmare and 99 in Hell (a plain monster's cap is 45, 71
 * and 96, a champion's 47, 73 and 98). Here the act bosses and the super uniques meet the hero's level by that rule, so
 * a boss stays a check however far ahead she is; the horde doesn't (the review's "not doing").
 */
export const TERROR_ZONE = { lead: 5, cap: { normal: 48, nightmare: 74, hell: 99 } } as const;

/**
 * The lead a super unique takes over her on a fresh Normal run since phase-2's re-scope
 * (docs/balance/2026-10-17-phase-2-rescope.md): none, so it still rises to her level and stays a check, but Terror Zones'
 * +5 waits for Nightmare and Hell. Normal's act bosses don't rise at all (enemies.ts meetHerLevel). Normal is the
 * newcomer's and keeps live's fresh numbers (HOR-446, 17 Oct): at +5, Duriel at 36 against her 31 killed 3 of 21 fresh
 * runs, and at her own level he still took 6 of 105 in Act II, against 1 of 63 on main.
 */
export const NORMAL_LEAD = 0;

/**
 * The level a boss of D2 level `own` meets a hero of `heroLevel` at, on `difficulty`'s scale: max(own, min(her level +
 * `lead`, the cap)). One above the cap keeps its own: Normal's Baal is 60 whatever her level.
 */
export function metLevel(own: number, heroLevel: number, difficulty: Difficulty, lead: number = TERROR_ZONE.lead): number {
  return Math.max(own, Math.min(heroLevel + lead, TERROR_ZONE.cap[difficulty]));
}

/**
 * How many levels D2 puts `e` above the monster it is (ELITE_LEVELS): 3 for a unique or its minion, 2 for a champion;
 * plus, for an act boss or a super unique, the levels it rose to meet the hero (Enemy.lift, enemies.ts meetHerLevel).
 */
export function eliteLevels(e: Enemy): number {
  const lift = e.lift ?? 0;
  if (e.rank === 'actBoss') return lift;
  if (e.rank === 'boss') return ELITE_LEVELS.unique + lift;
  if (e.leader?.rank === 'boss') return ELITE_LEVELS.unique;
  return e.rank === 'champion' ? ELITE_LEVELS.champion : 0;
}

/** The share of experience a character of `level` keeps (experience.txt ExpRatio). */
export function expRatio(level: number): number {
  return level < EXP_RATIO_FROM ? 1 : EXP_RATIO[Math.min(level, EXP_RATIO_FROM + EXP_RATIO.length - 1) - EXP_RATIO_FROM] / 1024;
}

/**
 * A monster's D2 level in the run's terms. On Normal it's its monstats Level, as in D2. On Nightmare and Hell D2 uses
 * the area's level instead; a run there still starts at level 1 with monsters scaled from their Normal numbers, so it's
 * the area's Normal level at this point of the run (itemLevelAt). An act boss is at its own level; elites add D2's, and
 * an act boss or super unique the levels it rose to meet the hero (HOR-456). A
 * Cow run's herd is at the farm's level as it climbs (HOR-375, Enemy.level).
 */
export function monsterLevel(world: World, e: Enemy): number {
  if (e.rank === 'actBoss') return actBossItemLevel(world.act, 'normal') + eliteLevels(e);
  const own = world.difficulty === 'normal' && e.type.level > 0 ? (e.level ?? e.type.level) : itemLevelAt(world.time / 60, 'normal');
  return own + eliteLevels(e);
}

/**
 * A fresh Nightmare or Hell run's experience lead (HOR-483): the levels experienceLevel puts its monsters above
 * monsterLevel's (Normal's area level by the run's clock), so D2's penalty bites that much later. HOR-450 took the
 * 18-level lead every run had away, right for Normal and the continued run, whose monsters stand at their own levels; a
 * fresh hard run's don't. Her hero starts at level 1 against a share of Nightmare's or Hell's life and hit (difficulty.ts
 * TAKEN), and her carried gear works only from its Required Level (HOR-451). Without the lead she stood about 10 levels
 * over Normal's area level keeping 5% of a kill: level 20 at 6:00, a finished Normal's gear (asking 25) on after 8
 * minutes, and a naked hero dead in 8 of 14 fresh Nightmares. 12, measured against 0 and 18, is the smallest that brings
 * the naked Nightmare and a red-geared Hell into the pacing check's deaths band and the carried gear on by about 3:00
 * (docs/balance/2026-10-17-fresh-hard-runs.md). HOR-465's start as the hero who beat the difficulty below retires fresh
 * hard runs, and this lead with them.
 */
export const FRESH_HARD_LEAD = 12;

/**
 * The monster's level the level-difference penalty goes by (killExperience). In a run continued past Baal (HOR-383)
 * it's D2's own on the difficulty, as in D2: the area's level at this point of the difficulty's acts (itemLevelAt on
 * Nightmare or Hell, each act ACT_LENGTH of its clock), an act boss's its own there, the Secret Cow Level's the farm's;
 * the hero came in with that difficulty's levels. On Normal monsterLevel's; in a fresh Nightmare or Hell run
 * monsterLevel's and FRESH_HARD_LEAD. A Terror tier's (HOR-558) are the tier's, and its act boss's his there.
 */
export function experienceLevel(world: World, e: Enemy): number {
  if (world.difficulty === 'normal') return monsterLevel(world, e);
  if (!continuedRun(world)) return monsterLevel(world, e) + FRESH_HARD_LEAD;
  // A Terror tier's (HOR-558) at its level; its boss at his, and either risen to meet her (HOR-456, eliteLevels' lift).
  if (world.terror) return (e.rank === 'actBoss' ? tierBossLevel(world.terror.tier) : world.terror.level) + eliteLevels(e);
  if (e.rank === 'actBoss') return actBossItemLevel(world.act, world.difficulty) + eliteLevels(e);
  const clock = world.act * ACT_LENGTH + Math.min(Math.max(0, world.time - world.actStart), ACT_LENGTH);
  return (world.farmLevel?.level ?? itemLevelAt(clock / 60, world.difficulty)) + eliteLevels(e);
}

/**
 * A kill's experience after D2's level-difference penalty, for the hero's level when it falls: D2's own, her level
 * against the monster's (HOR-450). This game used to read her level 18 below her own (a LEVEL_LEAD), so the penalty
 * bit only 24 levels over her monsters and she ran 13-28 above them, level 29 as Andariel came and 67 at Baal. Without
 * it she levels as D2's character does, quickly while her monsters keep up and slowly once she's ahead of her area
 * (docs/balance/2026-10-17-experience-lead.md).
 *
 * Below a monster D2 cuts it too (HOR-546): under level 25 past 5 levels by its second table, from 25 by her level
 * over its. That goes by the monster's own level: a fresh Nightmare or Hell run's FRESH_HARD_LEAD is this game's, there
 * to delay the penalty above, and its level-1 hero isn't 12 levels below her first monsters.
 */
export function killExperience(world: World, e: Enemy): number {
  const hero = world.player.level;
  const above = hero - experienceLevel(world, e);
  if (above > FREE_LEVELS) return (e.xp * LEVEL_DIFFERENCE[Math.min(above - FREE_LEVELS, LEVEL_DIFFERENCE.length) - 1]) / 256;
  const level = world.difficulty !== 'normal' && !continuedRun(world) ? monsterLevel(world, e) : hero - above;
  if (level <= hero) return e.xp;
  if (hero >= ABOVE_RATIO_FROM) return (e.xp * hero) / level;
  const below = level - hero;
  return below <= FREE_LEVELS ? e.xp : (e.xp * LEVEL_DIFFERENCE_BELOW[Math.min(below - FREE_LEVELS, LEVEL_DIFFERENCE_BELOW.length) - 1]) / 256;
}
