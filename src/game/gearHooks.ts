// What of gear's D2 skills (gearSkills.ts, HOR-171) the low-level modules reach: hits rolling procs (strikes.ts,
// combat.ts), the classes counting an item's skill level, the item stats naming its auras. It imports nothing, as
// gearSkills.ts imports every class's kit, and the kits these modules: importing it from them would be a cycle.
import { d2Average } from './classes/d2Damage.ts';
import type { Enemy, World } from './types.ts';
import { TEMPER_STEP } from '../leaderboard/forge.ts';

/**
 * The Paladin's auras an item can carry for any class: every one of them, a source centred on the hero (classes/paladin.ts
 * wearAuras, HOR-1691). Holy Fire, Freeze and Shock, Conviction and Sanctuary strike round her; the rest lift her as his
 * passives do (Player.auraLifts), at the item's level or her own if it's higher. On the mercenary's gear, one is centred
 * on him (merc.ts bearGearAuras, HOR-3549).
 */
export const GEAR_AURAS = new Set([
  'might',
  'holyFire',
  'holyFreeze',
  'holyShock',
  'concentration',
  'fanaticism',
  'conviction',
  'thorns',
  'blessedAim',
  'vigor',
  'defiance',
  'prayer',
  'resistFire',
  'resistCold',
  'resistLightning',
  'salvation',
  'cleansing',
  'meditation',
  'redemption',
  'sanctuary',
]);

/**
 * The gear skills whose power doesn't come from the hero's own (HOR-3711): Static Field's share of every monster's
 * life, Revive's army, Corpse Explosion's share of a corpse's, and Iron Maiden's, Spirit of Barbs' and the Iron Golem's
 * blows sent back, which grow with the tier, not with her. A proc of one rests GEAR_REST after it casts and an item's
 * charges of one run out for the run (gearSkills.ts, HOR-3552); every other gear skill hits with her power, as her
 * own spells do, and rests PROC_REST, its charges never running out.
 */
export const RESTED: ReadonlySet<string> = new Set(['staticField', 'revive', 'corpseExplosion', 'ironMaiden', 'spiritOfBarbs', 'ironGolem']);

/** Seconds a RESTED skill's proc rests after it casts, and the least between its charge's casts (HOR-3552). */
export const GEAR_REST = 5;

/**
 * The most charges of a RESTED skill a run spends, the gear's of one charge stat added up (HOR-180): the most a unique
 * or set item in the game carries of one, Corpsemourn's 40 Corpse Explosion (Blood Raven's Charge's 30 Revive, Bonehew's
 * 30 Corpse Explosion, Metalgrid's 20 Iron Maiden, Wisp Projector's 11 Spirit of Barbs), so Eternity's 88 Revive
 * spend like that most.
 */
export const RESTED_CHARGES = 40;

/** The charges of skill `id` a run spends of an item's `charges`: RESTED_CHARGES at most of a RESTED skill's. */
export const runCharges = (id: string, charges: number) => (RESTED.has(id) ? Math.min(RESTED_CHARGES, charges) : charges);

/**
 * Seconds any other proc rests after it casts: a D2 hero's blows land a few times a second, but a hit here can be one
 * of dozens a second (Strafe, Whirlwind, a horde clawing at once).
 */
export const PROC_REST = 0.35;

/**
 * The skills an item casts that no kit has (HOR-6135; the owner, 4 Nov: "The Hellfire Torch's Firestorm. Do it. Add
 * it."): Diablo's Firestorm, skills.txt's DiabWall, the Hellfire Torch's proc, which firestorm.ts casts.
 */
export const GEAR_ONLY_SKILLS: ReadonlySet<string> = new Set(['diabWall', 'markOfTheBear', 'markOfTheWolf']);

/**
 * Metamorphosis's marks (HOR-7670), D2R's skills.txt Mark of the Bear and Mark of the Wolf, which no kit has: a strike in
 * the form grants its mark for 4,500 frames, 180 s (auralencalc), its two stats (aurastat1-2, Param1-2) on her: the
 * bear's attack rate 25 and damageresist 20, the wolf's item_tohit_percent 30 and item_maxhp_percent 40. As the items'
 * stats they are (itemStats.ts EFFECTS): Increased Attack Speed, Damage Reduced %, Attack Rating % and Increase Maximum
 * Life %. The Druid holds every form he has at once here (HOR-3151), so each mark comes with a strike while he holds its
 * form (classes/druid.ts holdsForm), his own or his gear's; another hero has no form, and neither mark.
 */
export const MARKS: Readonly<Record<string, { form: 'wolf' | 'bear'; mods: readonly { stat: 'attackSpeed' | 'damageReduction' | 'attackRating' | 'lifePercent'; value: number }[] }>> = {
  markOfTheBear: { form: 'bear', mods: [{ stat: 'attackSpeed', value: 25 }, { stat: 'damageReduction', value: 20 }] },
  markOfTheWolf: { form: 'wolf', mods: [{ stat: 'attackRating', value: 30 }, { stat: 'lifePercent', value: 40 }] },
};

/**
 * A mark's stats at the proc's level (MARKS): D2R's at level 1, and each level past it, a temper's at Charsi's Forge,
 * adds TEMPER_STEP of them, as a temper raises an amount line by 40% of its roll (HOR-8992: the level did nothing, so a
 * tempered mark was the plain one). Its 180 s stay, as each strike in the form renews it.
 */
export function markMods(id: string, level: number) {
  return MARKS[id].mods.map(({ stat, value }) => ({ stat, value: value + Math.max(1, Math.round(value * TEMPER_STEP)) * Math.max(0, level - 1) }));
}

/** A mark's seconds (MARKS): skills.txt's auralencalc 4500, at D2's 25 frames a second. */
export const MARK_SECONDS = 4500 / 25;

/** The Firestorm's id as an item's stats name it (itemStats.ts castable: skills.txt's DiabWall), and Diablo's flame it burns in (monster-missiles.json). */
export const FIRESTORM = 'diabWall';
export const FIRESTORM_FLAME = 'diabwall';

/** Whether `player`'s gear casts the Firestorm (a proc:<trigger>:diabWall:<level> of hers): the act loads its flames (stage.ts). */
export const wearsFirestorm = (player: { gearSkills?: Partial<Record<string, number>> }) =>
  Object.keys(player.gearSkills ?? {}).some((stat) => stat.split(':')[2] === FIRESTORM);

/** The rest a proc of skill `id` takes after it casts. */
export const procRest = (id: string) => (RESTED.has(id) ? GEAR_REST : PROC_REST);

/**
 * A proc's item line, with the rest a RESTED skill's takes after it, which D2's line doesn't say: "... on striking (5s
 * cooldown)". Another's is D2's line.
 */
export function procLine(line: string, id: string) {
  return RESTED.has(id) ? `${line} (${GEAR_REST}s cooldown)` : line;
}

/** D2's frames a second, for skills.txt's lengths. */
const FRAMES = 25;

/**
 * Seconds gear's Bone Armor and Cyclone Armor hold (HOR-180). D2's hold until their pool is spent (skills.txt Bone
 * Armor ln12, 20 points +10 a level; Cyclone Armor's 40 +12), with no length; here each is its passive's share of every
 * hit, with no pool, so it holds this long: a proc when struck casts it again as the hits come, a charge once it ends.
 */
export const ARMOR_HOLD = 30;

/**
 * The passives here that are timed spells in D2, which gear's procs and charges cast (HOR-1028), with D2's length in
 * seconds at the item's D2 level `l` (skills.txt auralencalc): Enchant ln12 (3600 frames, +600 a level), Venom ln12
 * (3000, +100), Fade and Burst of Speed ln56 (3000, +300), Lower Resist ln34 (500, +50), Slow Missiles ln34 (300, +150). While one lasts
 * the hero has that passive at the item's level, or her own if it's higher (upgrades.ts syncPassives,
 * Player.gearPassives). Lower Resist's is the Necromancer's passive here, every monster's resistances, and Slow
 * Missiles the Amazon's, every monster's missiles, where D2's curse the one struck. Bone Armor and Cyclone Armor, D2's
 * absorb shields, are passives here too, held ARMOR_HOLD (HOR-180: Bone's, Rain's and Infinity's).
 */
export const GEAR_PASSIVES: Record<string, (l: number) => number> = {
  enchant: (l) => (3600 + 600 * (l - 1)) / FRAMES,
  venom: (l) => (3000 + 100 * (l - 1)) / FRAMES,
  fade: (l) => (3000 + 300 * (l - 1)) / FRAMES,
  // Burst of Speed (skills.txt Quickness), ln56 as Fade's: Mania's proc on striking (HOR-7670).
  quickness: (l) => (3000 + 300 * (l - 1)) / FRAMES,
  lowerResist: (l) => (500 + 50 * (l - 1)) / FRAMES,
  slowMissiles: (l) => (300 + 150 * (l - 1)) / FRAMES,
  boneArmor: () => ARMOR_HOLD,
  cycloneArmor: () => ARMOR_HOLD,
};

/**
 * D2's Enchant on whoever gear casts it on (HOR-4025): skills.txt's fire 16-20 and 3, 7, 11, 15, 19 / 5, 9, 13, 17, 21
 * more a level, HitShift 7, the average in D2's points on every attack (items.ts enchantAdds), at the item's D2 level.
 * Gear's Enchant gave the Sorceress's passive alone, her fire skills' +%, and a Paladin wearing Lava Gout nothing.
 */
export const enchantFire = d2Average(16, [3, 7, 11, 15, 19], 20, [5, 9, 13, 17, 21], 7);

/** Venom's length, skills.txt ELen 10 frames: its poison over 0.4 s, whatever the gear's own lasts. */
export const VENOM_SECONDS = 10 / FRAMES;

/**
 * D2's Venom on whoever gear casts it on (HOR-4025): skills.txt's poison 24-32 and 6, 8, 10, 12, 14 more a level each,
 * HitShift 6, a frame for its 10 frames, the dose in D2's points each weapon blow leaves (strikes.ts wounds), at the
 * item's D2 level. Gear's Venom gave the Assassin's passive alone, her claws' poison, and anyone else nothing.
 */
export const venomDose = (d2Level: number) => d2Average(24, [6, 8, 10, 12, 14], 32, [6, 8, 10, 12, 14], 6)(d2Level) * VENOM_SECONDS * FRAMES;

/**
 * The gear passives and auras whose work runs in their class's update (Slow Missiles in the Amazon's, Redemption's
 * healing in the Paladin's, HOR-6329; Evade's "is she on the move" in the Amazon's, HOR-8972: Hysteria's +6 Evade
 * never slipped a hit off her class): it runs while she has one.
 */
export const PASSIVE_UPKEEP: ReadonlySet<string> = new Set(['slowMissiles', 'redemption', 'evade']);

/** The hard points a D2 skill takes; a skill here goes to its maxLevel instead. */
export const D2_LEVELS = 20;

/** An item's D2 skill level as this game's: its share of D2's 20, at least 1. */
export function gameLevel(d2Level: number, maxLevel: number) {
  return Math.max(1, Math.round((d2Level * maxLevel) / D2_LEVELS));
}

/**
 * A gear skill's level (gearSkills.ts): gameLevel, never past the skill's `maxLevel` (HOR-3711), where an item's D2
 * level past 20 took it (Marrowwalk's level 33 Bone Prison cast at 13 of 8). A hireling's skills keep gameLevel's.
 */
export function gearLevel(d2Level: number, maxLevel: number) {
  return Math.min(maxLevel, gameLevel(d2Level, maxLevel));
}

/** The other way: a skill's `level` here of its `maxLevel` as D2's hard points, its share of D2's 20. */
export function d2Level(level: number, maxLevel: number) {
  return Math.round((level * D2_LEVELS) / maxLevel);
}

/** What a gear skill deals as it casts (World.source), for the balance probe and the kits that ask who is casting. */
export const gearSource = (id: string) => `gear ${id}`;

/**
 * Whether the skill casting now is the gear's (gearSkills.ts cast), not the hero's: what it leaves flying is the item's
 * (HOR-2107; a Druid's forms gate nothing since HOR-3151, his own skills included).
 */
export const isGearCast = (source: string | null | undefined) => !!source?.startsWith('gear ');

/**
 * Whether `world` is casting a gear skill now (isGearCast of its World.source). A skill an item gives is D2's skill at
 * the item's level and nothing more (the owner, 1 Nov, HOR-5261): none of the hero's options on it, none of what our
 * evolution carries from its base. A kit's cast reads this where it would add them.
 */
export const castingFromGear = (world: object) => isGearCast((world as { source?: string | null }).source);

/**
 * A proc's or a charge's cast (gearSkills.ts cast sets World.castD2 to the item's D2 level): what an item casts at D2's
 * numbers at that level (HOR-5884). A "+N to <skill>" line leaves castD2 unset and casts the class's own skill at N of
 * this game's levels (the owner, 2 Nov), with only none of her options and nothing carried from its base (HOR-5261).
 */
export const castingFromCharge = (world: object) => castingFromGear(world) && (world as { castD2?: number }).castD2 !== undefined;

/**
 * The D2 level a gear skill casts at (HOR-5261): a proc's or a charge's own (World.castD2), else a "+N to <skill>"
 * line's `level`, its N with the hero's +all skills, as D2 counts an oskill's.
 */
export const gearD2Level = (world: object, level: number) => (world as { castD2?: number }).castD2 ?? level;

/**
 * What rolls a gear's procs: a blow that landed (`hit`: on striking and on attack), a hit taken, a kill (HOR-1019), her
 * death and her level gained in a run (HOR-180).
 */
export type ProcTrigger = 'hit' | 'struck' | 'kill' | 'death' | 'levelup';
type ProcRoll = (world: World, trigger: ProcTrigger, target?: Enemy) => void;
let roll: ProcRoll = () => {};

/**
 * Rolls the gear's procs for a blow that landed (`hit`: on striking and on attack), a hit taken, a kill, a death or a
 * level. `target`: the monster struck, or the one that struck, where there is one: a curse a mercenary's gear casts goes
 * on it (HOR-4025).
 */
export function rollProcs(world: World, trigger: ProcTrigger, target?: Enemy) {
  roll(world, trigger, target);
}

/** gearSkills.ts hands in its proc roll as it loads. */
export function useProcRoll(procs: ProcRoll) {
  roll = procs;
}
