import { warlockInstalled } from './warlockInstalled.ts';

// D2 1.14's skills.txt damage columns, for the classes whose numbers stand to one another as D2's do (HOR-205 the
// Amazon's bow shots, HOR-204 the Assassin's Fire Blast, Wake of Fire and martial arts). Moved here from amazon.ts.

/**
 * A skills.txt damage column at D2 skill level `level`: its base, then its rise a level (levels 2-8, 9-16, 17-22,
 * 23-28, 29 on: the *Lev1-5 columns), at HitShift (8 is whole points, 7 halves them).
 */
export function d2SkillDamage(base: number, perLevel: readonly number[], hitShift: number, level: number) {
  const brackets = [8, 16, 22, 28, Infinity];
  let damage = base;
  let from = 1;
  brackets.forEach((to, i) => {
    damage += perLevel[i] * Math.max(0, Math.min(level, to) - from);
    from = to;
  });
  return (damage * 2 ** hitShift) / 256;
}

/** A D2 skill's average damage a hit at D2 level `level`, from its skills.txt min and max columns. */
export const d2Average =
  (min: number, minLev: readonly number[], max: number, maxLev: readonly number[], hitShift: number) => (level: number) =>
    (d2SkillDamage(min, minLev, hitShift, level) + d2SkillDamage(max, maxLev, hitShift, level)) / 2;

/**
 * D2 levels a level of gear's +skills is worth to a spell's or a summon's damage (HOR-3526): a card level's, as a card's
 * 8 levels stand for D2's 20 hard points (gearHooks.ts d2Level), 2.5. D2's own is one, on top of 20 hard points: on a
 * card of 8 the same +skills would grow a spell 2.5 times as slowly as its 8 levels did, and a caster's gear, whose
 * damage is +skills where an attacker's multiplies his weapon's, would barely scale (the owner, 26 Oct).
 */
export const GEAR_D2_LEVELS = 2.5;

/**
 * D2 levels a level of gear's +skills is worth to the Sorceress's, the Necromancer's, the Druid's and the Assassin's
 * spells, traps and summons (HOR-4195), and the Paladin's since HOR-8669 (CASTER_RATE_CLASSES), where the Amazon's and
 * the Barbarian's keep GEAR_D2_LEVELS. An attacker's gear multiplies his blows (Enhanced Damage, Deadly Strike, Crushing
 * Blow: a live tier-15 Paladin reads Attack Damage +1,575%); a caster's has nothing like it but her +skills, which grew
 * Meteor ×3.8 at +12. At 4 it grows ×5.5, and her classes' damage with their gear: the Static Field Sorceress's kills ×1.2-1.3 in the ladder's arena from Nightmare to
 * tier 50 (docs/balance/2026-10-28-caster-damage.md).
 */
export const CASTER_GEAR_D2_LEVELS = 4;

/** The classes whose spells take CASTER_GEAR_D2_LEVELS (HOR-4195): those whose gear multiplies no weapon of theirs. */
// The Warlock in his playtest (HOR-4429): his miasma, fire, sigils, Blade Warp and demons are spells and summons that no
// weapon of his multiplies, so his "+% to <Element> Skill Damage" multiplies as theirs does (combat.ts elementPool).
// Cleave, Echoing Strike and Mirrored Blades swing his weapon's physical damage (attackPower), as the Assassin's
// martial arts do among the casters.
export const GEAR_CASTERS: readonly string[] = ['sorceress', 'necromancer', 'druid', 'assassin', ...(warlockInstalled ? ['warlock'] : [])];

/**
 * The classes whose spells, traps and summons take CASTER_GEAR_D2_LEVELS: the four GEAR_CASTERS and the Paladin
 * (HOR-8669, the owner, 26 Nov). His Blessed Hammer, Fist of the Heavens, Holy Bolt and Holy Shield took GEAR_D2_LEVELS
 * as the Barbarian's do, though nothing of his gear multiplies them either, so the Hammerdin fell to 0.63-0.74 of the
 * median Paladin build past T30 (docs/balance/2026-11-15-paladin.md) and live's T100 board takes Blessed Hammer in 15%
 * of runs, Fist of the Heavens in 20%. His weapon skills keep GEAR_D2_LEVELS (WEAPON_GEAR_D2_LEVELS).
 */
export const CASTER_RATE_CLASSES: readonly string[] = [...GEAR_CASTERS, 'paladin'];

/** D2 levels a gear level is worth to class `cls`'s spells, traps and summons. */
export const gearD2Levels = (cls: string) => (CASTER_RATE_CLASSES.includes(cls) ? CASTER_GEAR_D2_LEVELS : GEAR_D2_LEVELS);

/**
 * D2 levels a gear level is worth to a weapon skill's +% under D2's recipe (weaponRecipe.ts d2SkillLevel, HOR-8656), where
 * a class's own differs from its spells' (gearD2Levels). Gear's fire, cold, lightning and magic went flat as D2's, where
 * they had ridden the skill's old blow and Attack Damage, a share of it growing with every level; the physical part now
 * carries the weapon classes' depth, as in D2, and their +skills count for it at these: the Barbarian 5 (was 2.5), the
 * Amazon 4 (2.5), the Druid 6 (4). On the deep live heroes of 25 Nov with physical gear it held them at x0.97-1.08
 * (HOR-8656's record); the Assassin, whose gear's elements rode little, keeps her spells', and the Paladin his 2.5, where
 * his spells take the casters' 4 since HOR-8669.
 */
export const WEAPON_GEAR_D2_LEVELS: Partial<Record<string, number>> = { barbarian: 5, amazon: 4, druid: 6, paladin: GEAR_D2_LEVELS };
/** D2 levels a gear level is worth to class `cls`'s weapon skills' +% (WEAPON_GEAR_D2_LEVELS, else gearD2Levels). */
export const weaponGearD2Levels = (cls: string) => WEAPON_GEAR_D2_LEVELS[cls] ?? gearD2Levels(cls);

/**
 * A skill's pace past D2's (HOR-4195) for whoever casts it: `pace` for the four GEAR_CASTERS, 1 for the others, so an
 * item's casts of the skill (Thunderstroke's Lightning on an Amazon) deal as before.
 */
export const casterPace = (player: { cls: string }, pace: number) => (GEAR_CASTERS.includes(player.cls) ? pace : 1);

/**
 * Each spell's, trap's and summon's skills.txt damage columns (HOR-3526), the elemental and physical min and max
 * summed: their base at level 1, then their five rises a level (levels 2-8, 9-16, 17-22, 23-28, 29 on), as
 * d2SkillDamage reads them. Only what a skill's growth with gear's +skills needs (d2GearGrowth): the ratio of two
 * levels, so HitShift and the halving cancel out. Weapon skills aren't here: their damage is the weapon's, which their
 * gear multiplies already. A skill with no damage row in D2 (the Skeletal Mage's, Hammer of Zakarum's) isn't either.
 */
const D2_DAMAGE_COLUMNS: Readonly<Record<string, readonly [number, readonly number[]]>> = {
  blaze: [12, [4, 6, 8, 12, 18]], // Blaze
  blizzard: [120, [31, 61, 91, 111, 131]], // Blizzard
  chainLightning: [41, [11, 13, 15, 15, 15]], // Chain Lightning
  chargedBolt: [12, [2, 2, 4, 6, 8]], // Charged Bolt
  chillingArmor: [20, [5, 9, 13, 17, 21]], // Chilling Armor
  fireBall: [40, [28, 48, 58, 68, 78]], // Fire Ball
  fireBolt: [18, [6, 10, 18, 38, 110]], // Fire Bolt
  fireWall: [35, [18, 28, 42, 42, 42]], // Fire Wall
  frostNova: [12, [9, 13, 17, 21, 25]], // Frost Nova
  frozenOrb: [170, [41, 49, 57, 59, 61]], // Frozen Orb
  glacialSpike: [80, [29, 53, 57, 61, 65]], // Glacial Spike
  hydra: [67, [24, 32, 40, 48, 56]], // Hydra
  iceBlast: [40, [29, 57, 85, 113, 141]], // Ice Blast
  iceBolt: [16, [5, 9, 13, 17, 21]], // Ice Bolt
  inferno: [96, [48, 53, 57, 65, 73]], // Inferno
  lightning: [41, [8, 12, 20, 28, 36]], // Lightning
  meteor: [180, [48, 80, 160, 164, 168]], // Meteor
  nova: [21, [14, 16, 18, 20, 22]], // Nova
  shiverArmor: [28, [9, 13, 17, 21, 25]], // Shiver Armor
  thunderStorm: [101, [20, 20, 22, 22, 22]], // Thunder Storm
  boneSpear: [40, [16, 18, 25, 37, 49]], // Bone Spear
  boneSpirit: [50, [33, 35, 37, 39, 41]], // Bone Spirit
  fireGolem: [37, [19, 21, 23, 25, 27]], // FireGolem
  // Clay Golem's damagepercent, skills.txt passivecalc3 par2 * (lvl - 1): its blow +35% a level over its own (HOR-7543).
  // Blood Golem's is the same (par4 35) and Iron Golem's comes from its item; both evolve from Clay here and grow as
  // its row does (skills.ts evolvedScaleOf). By the card's line alone Clay grew ×3.3 at +20, Fire Golem ×6.
  clayGolem: [100, [35, 35, 35, 35, 35]], // Clay Golem
  poisonDagger: [58, [20, 30, 40, 46, 52]], // Poison Dagger
  poisonExplosion: [32, [4, 8, 12, 16, 20]], // Poison Explosion
  poisonNova: [45, [8, 12, 18, 28, 32]], // Poison Nova
  raiseSkeleton: [0, [0, 1, 2, 3, 4]], // Raise Skeleton
  teeth: [12, [4, 5, 7, 9, 11]], // Teeth
  blessedHammer: [28, [16, 20, 24, 26, 28]], // Blessed Hammer
  fistOfTheHeavens: [350, [30, 60, 90, 110, 130]], // Fist of the Heavens
  holyBolt: [24, [16, 21, 28, 34, 43]], // Holy Bolt
  holyShield: [9, [4, 6, 8, 8, 8]], // Holy Shield
  arcticBlast: [61, [32, 37, 41, 49, 60]], // Arctic Blast
  eruption: [40, [12, 24, 32, 37, 45]], // Eruption (Fissure), HOR-5249: it grew with gear's +skills by its card's line alone
  armageddon: [120, [39, 55, 69, 87, 104]], // Armageddon
  firestorm: [9, [6, 11, 15, 29, 44]], // Firestorm
  hurricane: [75, [14, 20, 24, 28, 32]], // Hurricane
  moltenBoulder: [36, [18, 30, 42, 54, 66]], // Molten Boulder
  raven: [6, [2, 2, 2, 2, 2]], // Raven
  summonGrizzly: [90, [20, 30, 40, 52, 60]], // Summon Grizzly
  summonSpiritWolf: [8, [2, 4, 8, 10, 16]], // Summon Spirit Wolf
  summonFenris: [19, [4, 6, 12, 17, 24]], // Summon Fenris
  tornado: [60, [16, 29, 41, 49, 57]], // Tornado
  twister: [28, [8, 14, 21, 27, 33]], // Twister
  volcano: [36, [8, 16, 24, 32, 44]], // Volcano
  plaguePoppy: [28, [14, 24, 30, 34, 38]], // Plague Poppy
  bladeFury: [18, [6, 10, 16, 16, 16]], // Blade Fury
  bladeSentinel: [16, [6, 8, 10, 10, 10]], // Blade Sentinel
  bladeShield: [31, [10, 12, 14, 14, 14]], // Blade Shield
  chargedBoltSentry: [16, [6, 8, 12, 14, 16]], // Charged Bolt Sentry
  deathSentry: [51, [8, 14, 22, 28, 34]], // Death Sentry
  lightningSentry: [21, [10, 16, 24, 34, 44]], // Lightning Sentry
  mindBlast: [30, [4, 10, 16, 16, 16]], // Mind Blast
  psychicHammer: [16, [10, 14, 18, 22, 26]], // Psychic Hammer
  wakeOfFireSentry: [15, [4, 6, 11, 15, 19]], // Wake of Fire Sentry
  infernoSentry: [70, [36, 44, 54, 66, 80]], // Inferno Sentry
  fireTrauma: [14, [8, 19, 44, 82, 124]], // Fire Trauma
  shockField: [22, [6, 12, 20, 30, 42]], // Shock Field
  warCry: [50, [12, 14, 16, 18, 20]], // War Cry
  // The Assassin's charge releases (HOR-5256, SkillDef.partColumns): skill damage in D2 beside a weapon blow, so not
  // under their skills' ids (softScale grows the blow by its own curve). The claws' skills.txt EMin/EMax, Phoenix
  // Strike's missiles.txt royalstrike* MinELev/MaxELev.
  'fistsOfFire.release': [16, [10, 21, 42, 63, 84]], // Fists of Fire
  'clawsOfThunder.release': [81, [20, 40, 60, 80, 100]], // Claws of Thunder
  'bladesOfIce.release': [50, [16, 20, 42, 62, 82]], // Blades of Ice
  royalstrikemeteor: [60, [20, 40, 62, 80, 96]], // royalstrikemeteor
  royalstrikechainlightning: [41, [20, 40, 60, 80, 100]], // royalstrikechainlightning
  royalstrikechaosice: [48, [8, 16, 25, 41, 57]], // royalstrikechaosice
  // D2R's Warlock (HOR-4429): his skills.txt rows in the player's D2R, read on the Mac and the owner's PC (15 Dec), as
  // numbers here as 1.14's are; no table of his is in the repo. Blood Boil's physical and fire parts are equal, one given.
  // His weapon skills (Cleave, Echoing Strike, Mirrored Blades) stay out, as the classic weapon skills do. Only his ids,
  // so the seven classes' growth is unchanged.
  bloodBoil: [30, [18, 22, 30, 42, 50]], // Blood Boil
  eldritchBlast: [8, [6, 12, 18, 30, 34]], // Eldritch Blast
  bladeWarp: [18, [6, 10, 16, 16, 16]], // Blade Warp
  ringOfFire: [16, [13, 17, 21, 24, 27]], // Ring of Fire
  miasmaBolt: [6, [4, 4, 7, 7, 10]], // Miasma Bolt
  flameWave: [30, [17, 26, 35, 38, 44]], // Flame Wave
  miasmaChains: [15, [4, 6, 6, 8, 8]], // Miasma Chains
  apocalypse: [180, [48, 96, 144, 170, 210]], // Apocalypse
  abyss: [60, [7, 14, 21, 28, 35]], // Abyss
};

/**
 * What gear's `bonus` levels multiply skill `id`'s damage by, by D2's own curve (HOR-3526): its skills.txt columns at
 * its D2 level and `d2Levels` more a gear level (GEAR_D2_LEVELS, a caster's CASTER_GEAR_D2_LEVELS), over at its D2
 * level. Its D2 level is the card's (gearHooks.ts d2Level, `level` of `maxLevel`), an evolution's 20 (its base maxed). 1
 * for a skill without D2 columns, no bonus, or none dealt at its own level.
 */
export function d2GearGrowth(id: string, evolved: boolean, level: number, maxLevel: number, bonus: number, d2Levels = GEAR_D2_LEVELS) {
  const columns = D2_DAMAGE_COLUMNS[id];
  if (!columns || bonus <= 0) return 1;
  const [base, steps] = columns;
  const from = evolved ? 20 : (level * 20) / maxLevel;
  const at = d2SkillDamage(base, steps, 8, from);
  return at > 0 ? d2SkillDamage(base, steps, 8, from + d2Levels * bonus) / at : 1;
}

/**
 * What an item's skill `id` deals at D2 level `d2` against at D2's 20 hard points (HOR-5261, the owner: an item gives its
 * skill at its level and only that skill): its skills.txt columns at `d2` over at 20. An evolution here has one level,
 * a maxed base's (d2GearGrowth counts it as 20), so an item's evolution deals that times this: Lightsabre's level 20
 * Chain Lightning as the evolution, Holy Thunder's level 7 0.38 of it, Death's level 44 2.2 times it. A base skill whose
 * item's level is past 20 (Destruction's level 22 Nova) casts at its maximum here times this. 1 for a skill without D2
 * columns, whose kit reads the item's level itself (gearHooks.ts gearD2Level).
 */
export function d2LevelScale(id: string, d2: number, from = 20) {
  const level = Math.max(1, d2);
  const columns = D2_DAMAGE_COLUMNS[id];
  if (!columns) return 1;
  const [base, steps] = columns;
  const at = d2SkillDamage(base, steps, 8, from);
  return at > 0 ? d2SkillDamage(base, steps, 8, level) / at : 1;
}

/**
 * Skill `id`'s skills.txt columns summed at D2 level `d2` (its min and max, HitShift aside), 0 without them: what one skill
 * deals against another in D2 at the same points. The Warlock's evolutions stand so to his bases (warlock.ts, HOR-4429).
 */
export function d2ColumnSum(id: string, d2 = 20) {
  const columns = D2_DAMAGE_COLUMNS[id];
  return columns ? d2SkillDamage(columns[0], columns[1], 8, d2) : 0;
}

/** Whether d2LevelScale reads D2's own columns for skill `id`. */
export const hasD2Columns = (id: string) => Object.hasOwn(D2_DAMAGE_COLUMNS, id);
