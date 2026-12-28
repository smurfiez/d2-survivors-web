import type { OrganCode } from '../pandemonium.ts';

/**
 * The Pandemonium Event's three levels (HOR-6176, step 4 of HOR-2136's ubers; the design on HOR-2136, 3 Nov): D2's
 * mini-uber levels, each a Terror tier's run that a set of the three keys opens (pandemonium.ts, terror.ts), its stage
 * acts/index.ts UBER_TIERS.
 *
 * Everything but the run's length is D2's 1.14 tables:
 * - levels.txt "Act 5 - Pandemonium 1" to "3" (LevelName "Pandemonium Run 1" to "3", which D2's string tables print
 *   as Matron's Den, the Forgotten Sands and the Furnace of Pain): their mon1-mon5, the monsters there (the catalog's
 *   Act V areas have them), and LevelType 4 (Act 1 - Crypt), 16 (Act 2 - Desert) and 35 (Act 5 - Lava, whose tiles are
 *   Act IV's lava and the Chaos Sanctuary's), the ground each lies on (terrain.ts UBER_AREAS).
 * - monstats.txt uberandariel (Lilith), uberduriel and uberizual (NameStr Duriel and izual: D2 names them as their
 *   bosses), each a code spawn of the extraction (tools/extract-monsters.ts CODE_SPAWNS) on its base boss's look:
 *   its AI and skills, its own row's damage, speed and resistances.
 * - treasureclassex.txt Uber Andariel, Uber Duriel, Uber Izual: Picks 1, NoDrop 0, the organ alone, so each drops his
 *   organ every time and nothing else (combat.ts).
 * Each uber stands in for his act's boss (`act`: Andariel's Act I, Duriel's Act II, the Chaos Sanctuary's Act IV): his
 * life a tier's act boss's of that act times D2's ratio of his Hell life to that boss's (`life`: the mean of his MinHP(H)
 * 6,500 and MaxHP(H) 6,600, over Andariel's 1,193, Duriel's 1,295 and Diablo's 1,577), his damage his own row's
 * over the boss's (enemies.ts sizedAs), at D2's level 110 at the least (uberLevel). No doom ever takes him.
 */

/** The three levels, in D2's order (levels.txt Pandemonium 1 to 3). */
export const UBER_LEVELS = ['matron', 'sands', 'furnace'] as const;
export type UberLevel = (typeof UBER_LEVELS)[number];

export interface UberDef {
  /** levels.txt LevelName, as D2's string tables print it. */
  name: string;
  /** The act whose boss he stands in for (0-based): his numbers, the act balance and the tab his offer is under. */
  act: number;
  /** levels.txt mon1-mon5. */
  monsters: string[];
  /** monstats.txt Id and NameStr, as D2 prints it; `standIn` his base boss, for an extraction from before HOR-6176. */
  boss: { monster: string; name: string; standIn: string };
  /** The organ he drops (treasureclassex.txt). */
  organ: OrganCode;
  /** His Hell life over his act's boss's. */
  life: number;
}

/** monstats.txt MinHP(H) 6,500 and MaxHP(H) 6,600 of each: the mean. */
const UBER_HP = 6550;

export const UBERS: Record<UberLevel, UberDef> = {
  matron: {
    name: "Matron's Den",
    act: 0,
    monsters: ['succubus8', 'succubuswitch9', 'corruptrogue6', 'cr_archer8', 'cr_lancer8'],
    boss: { monster: 'uberandariel', name: 'Lilith', standIn: 'andariel' },
    organ: 'dhn',
    life: UBER_HP / 1193,
  },
  sands: {
    name: 'Forgotten Sands',
    act: 1,
    monsters: ['swarm5', 'sandmaggot7', 'arach7', 'scarab8'],
    boss: { monster: 'uberduriel', name: 'Duriel', standIn: 'duriel' },
    organ: 'bey',
    life: UBER_HP / 1295,
  },
  furnace: {
    name: 'Furnace of Pain',
    act: 3,
    monsters: ['overseer6', 'dkmag3', 'megademon6', 'imp8'],
    boss: { monster: 'uberizual', name: 'Izual', standIn: 'izual' },
    organ: 'mbr',
    life: UBER_HP / 1577,
  },
};

/** monstats.txt Level(H) of the three: what a tier below it meets them at. */
export const UBER_LEVEL = 110;

/** Whether `value` names one of the three levels. */
export const isUberLevel = (value: unknown): value is UberLevel => (UBER_LEVELS as readonly unknown[]).includes(value);

/**
 * Uber Tristram (HOR-6185, step 5 of HOR-2136's ubers): levels.txt "Act 5 - Pandemonium Finale", D2's Tristram (its
 * map, LevelType Act 1 - Tristram) with no monsters of its own (MonDen 0, NumMon 0), which Diablo's Horn, Baal's Eye and
 * Mephisto's Brain open (cubemain.txt "Pandemonium Finale"). D2 lays it without Cain's gibbet, Wirt's body or the gold,
 * and spawns the three Prime Evils where the gibbet stands (SUnit.cpp's Pandemonium Finale), then the Hellfire Torch and
 * a Standard of Heroes drop where the last of them falls (QuestsFX.cpp QUESTSFX_UberPrimeEvil).
 */
export const FINALE_NAME = 'Uber Tristram';

/** The act Tristram is Act I's: the run's act, its smith and its tab. */
export const FINALE_ACT = 0;

export interface PrimeDef {
  /** monstats.txt Id, NameStr as D2 prints it, and his base boss, for an extraction from before HOR-6185. */
  monster: string;
  name: string;
  standIn: string;
  /** The act whose boss he is (0-based): his numbers and its balance. */
  act: number;
  /** His Hell life over his act's boss's (MinHP(H) and MaxHP(H) 6,500 and 6,600, the mean). */
  life: number;
  /** His AI's delay on Hell (monstats.txt aidel(H)), in seconds of D2's 25 frames: how often he raises his minions. */
  tick: number;
}

/**
 * The three (monstats.txt ubermephisto, uberdiablo, uberbaal), each with one element he's immune to (Mephisto lightning
 * and poison, Diablo fire, Baal cold: 110%), his base boss's look, AI and skills, his own row's damage and speed.
 */
export const PRIMES: PrimeDef[] = [
  { monster: 'ubermephisto', name: 'Mephisto', standIn: 'mephisto', act: 2, life: UBER_HP / 1471, tick: 6 / 25 },
  { monster: 'uberdiablo', name: 'Diablo', standIn: 'diablo', act: 3, life: UBER_HP / 1577, tick: 12 / 25 },
  { monster: 'uberbaal', name: 'Baal', standIn: 'baalcrab', act: 4, life: UBER_HP / 6336, tick: 12 / 25 },
];

/**
 * Their minions, D2's "UBER TWEAK"s (AiThink.cpp AITHINK_Fn146_UberMephisto, AITHINK_Fn147_UberDiablo, AiBaal.cpp
 * AITHINK_Fn145_UberBaal), each given no experience (UNITFLAG_NOXP):
 * - Mephisto raises one of `mephisto` (two Returned, two archers, a skeleton mage of each element) by the hero each
 *   tick, while fewer than 15 other monsters stand near her, or 30 with neither Diablo nor Baal near: alone, he swarms.
 * - Diablo opens a demon hole by her (`hole`, which spawns pit lords, `pitLord`, that drop nothing either) on a third of
 *   his ticks, alone with fewer than 10 pit lords and 2 holes near; else on 15% with fewer than 4 and none.
 * - Baal raises a wraith or a vampire (`baal`) at his feet on 45% of his ticks, alone with fewer than 15 of them near;
 *   else on 30% with fewer than 7.
 */
export const PRIME_MINIONS = {
  mephisto: ['skeleton8', 'skeleton8', 'sk_archer11', 'sk_archer11', 'skmage_fire7', 'skmage_ltng7', 'skmage_cold6', 'skmage_pois7'],
  hole: 'demonhole',
  pitLord: 'megademon6',
  baal: ['wraith9', 'vampire9'],
};
