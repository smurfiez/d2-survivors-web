// The Paladin: combat skills that auto-cast, and his auras as passives, drawn under him with their D2 overlays.
//
// What's his own, next to the Sorceress template:
//  - Auras need to act every frame (Holy Fire burns, Holy Freeze slows, Conviction weakens), and passives only get an
//    apply(player) once per level. So each aura passive records its level on the player, and an upkeep that his skills
//    start on their first cast (classes/upkeep.ts) runs them, draws the strongest one or two with their D2 overlays,
//    drives Charge's dash and keeps Holy Shield up.
//  - Melee skills (Zeal, Smite, Charge, Sacrifice, Vengeance) hit what's within reach of him and play his own attack
//    animations (A1, S1) over the run, without stopping him. Their blows can be critical strikes (Blessed Aim).
//  - Some auras work through the Player: Resist Fire, Cold and Lightning and Salvation add to his resistances
//    (Player.resist, capped with gear's as D2 caps them), Holy Shield to his shield's Chance to Block (skillBlock),
//    Thorns hurts back whatever strikes him in melee (Player.onMeleeHit), Prayer and Meditation are plain stats.
//    Cleansing's and the resists' faster recovery runs in the upkeep, and Redemption counts the slain in update(),
//    after everything that can kill.
//  - Conversion takes a monster off the field and raises it as a minion (minions.ts) with its own D2 art; when its time
//    is up it turns on him again, as D2's converted do.
//  - Evolutions follow D2's synergies where D2 has them: Holy Bolt + Holy Shock → Fist of the Heavens, Charge + Vigor,
//    Holy Shield + Defiance, Sacrifice + Redemption; and the auras his builds are played under: Blessed Hammer +
//    Concentration (the Hammerdin), Zeal + Might, the aura a Zealot fights under until Fanaticism (level 30, which would
//    hold Passion back as long) and the root of Fanaticism's own line (Might → Blessed Aim → Concentration →
//    Fanaticism), Smite + Fanaticism (the Smiter) and Vengeance + Conviction (the Avenger). Where D2 has no skill above
//    the base one, the evolution takes the name of a D2 unique or runeword that grants or raises it: Zakarum's Hand (a
//    Paladin's Rune Scepter; 1.14's gives Holy Freeze and Holy Shock), Passion, Herald of Zakarum, Exile, the Paladin
//    shield runeword that carries Defiance (HOR-143: Holy Shield's line ends with it, so it no longer evolves into
//    Sanctuary, which is an aura after Thorns and Holy Freeze), Rusthandle (+1-3 Vengeance), Alma Negra (a Paladin's
//    shield raising every skill of his, as no item grants Smite) and Bloodrise (+3 Sacrifice). The last three (HOR-2288,
//    HOR-2290, HOR-2291) keep their base's blow on one monster and add a horde's: the melee Paladins already lead the
//    bosses, and his kit had the fewest evolutions and skills to hold of any class.
//  - Sanctuary is an aura passive like the others: the undead that step onto his blessed ground are hurt and thrown out,
//    D2's own rule (HOR-2287); it threw every monster out of his blows' and hammers' reach, 44% of his kills in Hell.
//  - Synergies are D2 1.14's own (HOR-133, as the Sorceress's in HOR-121): skills.txt EDmgSymPerCalc and, for his
//    physical skills, their damage calc (Sacrifice, Zeal, Charge), at their par8 or par7; Vengeance's from its calcs;
//    every source in his kit, his auras' levels too. Those that aren't damage stay out: Holy Bolt's healing from
//    Prayer, Holy Shield's defence from Defiance. Holy Fire, Holy Freeze and Holy Shock are passives, so they take
//    theirs outside the skills' synergies (holySynergy, HOR-2068): +18%, +15% and +12% a hard point of their resist
//    aura and +6%, +7% and +4% of Salvation, on their pulse and on what they add to his attacks, as D2's
//    EDmgSymPerCalc raises both. Fist of the Heavens, his Combat tree's top, counts Holy Bolt's levels as D2's points
//    (kit.ts d2Synergies, HOR-2038), as every other class's tree tops do.
//  - Numbers are tuned for a survivors pace, not taken from skills.txt, but for his defensive kit's (HOR-176): Holy
//    Shield, the resist auras, Salvation, Prayer and Vigor are D2's own.
import { sumState } from '../checksum.ts';
import { monsterLook } from './art.ts';
import { SimMath } from '../simMath.ts';
import { cosmeticRandom } from '../cosmeticRandom.ts';
import { simRandom } from '../simRandom.ts';
import { terrorCaps } from '../terrorCaps.ts';
import { coldTakes } from '../chill.ts';
import { asReduced } from '../defense.ts';
import { MAX_RADIUS } from '../config.ts';
import { addFcr, castShare, fcrCard, fcrGain, fcrSpeed } from '../fcr.ts';
import { MEDITATION_REGEN } from '../overdrive.ts';
import { play } from '../audio.ts';
import { PROBE, probeTaken } from '../balanceProbe.ts';
import { noteHit } from '../deathCause.ts';
import { LIFE_PER_HP, type Behaviour } from '../bestiary.ts';
import { attackPower, coldLengthOn, damageArea, damageEnemy, damageShare, dealAs, enemiesWithin, isImmune, nearestEnemies, noteLowering, partSynergy, physicalTaken, power, randomEnemies, shove, type Caster } from '../combat.ts';
import { flash, schedule, shoot, spawnMissile, spawnZone, ZONE_TICK } from '../effects.ts';
import { curse, freeze } from '../afflictions.ts';
import { cursedResist } from '../playerAfflictions.ts';
import { castOption } from '../skillMods.ts';
import { attackAdds } from '../items.ts';
import { addVelocity } from '../frw.ts';
import { cardShare, d2SkillLevel, lnShare, weaponBonus, weaponHit } from '../weaponRecipe.ts';
import { castingFromCharge, d2Level, gearD2Level, gearLevel, gearSource } from '../gearHooks.ts';
import { d2LevelScale, d2SkillDamage } from './d2Damage.ts';
import { LIFE_SCALE } from '../life.ts';
import { dismissMinion, refreshMinion, spawnMinion, updateMinions, type Minion, type MinionDef } from '../minions.ts';
import { useSummonAuras } from '../summonAuras.ts';
import { turnedShare } from '../summonBodies.ts';
import { missileDirection } from '../missiles.ts';
import { strike as critStrike, knockDistance, strikeStats } from '../strikes.ts';
import type { Blow, Element, Enemy, EnemyRank, HostileMissile, Missile, Player, Projectile, World } from '../types.ts';
import { agree, alongLine, angleTo, decay, defenseReduced, defineClass, diminishing, evolvedScale, heading, inPath, linear, PACK_CANDIDATES, plural, reachAhead, steeredOff, steering, TARGET_RANGE, thickest, toughestOf, volley } from './kit.ts';
import { lureAt, lureReach, lureTime } from './lure.ts';
import { everyFrame, RidingOverlay } from './upkeep.ts';
import { kept } from '../monsterBank.ts';
import { keepPlainOffHero } from '../offHero.ts';

const CAST_TIME = 0.4;
// How far his sword (and shield) reaches past his own body and the monster's.
const REACH = 46;
// Blessed Hammer's spiral: it starts this far out, then winds outward at a steady pace (D2's spirals counter-clockwise).
const SPIRAL_START = 10;
// Offensive auras strike every 50 frames, D2's skills.txt perdelay (2 s; HOR-8039, it was every second), staggered so
// they don't all land on the same frame.
export const AURA_PULSE = 50 / 25;
/**
 * Another unit's holy aura (a Desert Mercenary's Holy Freeze, mercs/desert.ts) keeps its second and its old hit
 * (borneHit): its knob, DESERT_POWER, was set on them (HOR-1686).
 */
const BORNE_PULSE = 1;
/** Defiance's +% Defense at `l` (HOR-5089, defense.ts): skills.txt's skill_armor_percent, ln34 70 +10, at its D2 level. */
export const defianceDefense = (l: number) => (l > 0 ? ln(70, 10, d2Level(l, 5)) : 0);
/** Defiance's Damage Reduced at `l`: its +% Defense as points (kit.ts defenseReduced). */
export const defiance = (l: number) => defenseReduced(defianceDefense(l));
// The second-strongest aura is drawn faintly under the first, as D2 only ever shows one.
const SECOND_AURA_ALPHA = 0.35;
// Most aura hit overlays on monsters per pulse, so a packed screen doesn't drown in them.
const MAX_AURA_HITS = 24;
// Smite with Holy Shield up bashes with a blessed shield.
const SHIELD_SMITE = 1.3;
// How long Smite stops a monster attacking: bosses shake it off sooner, as D2's resist stuns.
const STUN: Record<EnemyRank, number> = { normal: 1.2, champion: 1, boss: 0.5, actBoss: 0.25, breakable: 0 };
// Charge's sprint, in world units a second.
const CHARGE_SPEED = 720;
// D2's Charge is how a Paladin closes on a boss: one in view draws his charge from this far (ahead of him, if he's running).
const BOSS_CHARGE_REACH = 340;
// The shortest charge along his run: with less room before where he's walking to (HOR-372), he walks.
const CHARGE_MIN = 60;
// A blessed hammer winding through a boss's big body strikes it again this often (D2's hammers grind a boss down).
const HAMMER_REHIT = 0.2;
// Sanctuary's blessed ground around him, and what it deals each half second, by aura level. Its reach isn't D2's (5 +1
// subtiles a level, 181 to 543 here): it throws the undead out past its edge (repel), where D2's knocks them back a step,
// so D2's reach threw every undead out of his blows (HOR-5220: the Paladins' kills on the ladder halved with Azurewrath).
// An item's is D2's, reach and step (HOR-5884, STRIKE_RANGE).
const sanctuaryRadius = (l: number) => 65 + 5 * l;
const sanctuaryDamage = (l: number) => 5 + 3 * l;
// Sacrifice costs him this share of his life a blow, never his last point of it. D2's 8% of the damage dealt grows
// with his damage and, as he swings on his own here, cost 2.5× this over a run; 1% halves 2%'s share of the damage
// he takes and kills no less (HOR-207, docs/balance/2026-10-15-sorc-barb-pala.md).
const SACRIFICE_COST = 0.01;
/**
 * Below this share of his life he holds Sacrifice back (HOR-182). In D2 the player chooses each swing and stops
 * sacrificing when low; here the hero swings on his own, so he makes the call a player would. His other skills fight on.
 */
export const SACRIFICE_HOLD = 0.4;
/** Whether Sacrifice is held back at this life. */
export const holdsSacrifice = (life: number, maxLife: number) => life < maxLife * SACRIFICE_HOLD;
// Vengeance's burst catches monsters this close to the one struck, for half; its cold chills this long.
const VENGEANCE_SPLASH = 40;
const VENGEANCE_CHILL = 1;
// Conversion turns monsters this close to him. The converted fight with twice their life (they turn back with their
// own share of what's left), shoot from this far if they're archers or casters, and are drawn in a pale gold.
const CONVERT_RANGE = 220;
const CONVERT_LIFE = 2;
const CONVERT_SHOT = 150;
const CONVERT_SHOT_SPEED = 420;
const CONVERT_TINT = 0xffe9b0;
// One that has just turned back on him can't be turned again for this long, so it's a different monster each time.
const CONVERT_REST = 5;
// Seconds ahead the monster bank keeps a converted's look, renewed each frame while it fights for him (keepConverted).
const CONVERT_HOLD = 3;
// What never turns besides champions and bosses: what can't walk off with him (nests, eggs, Diablo's Bone Prison, Baal's
// tentacles).
const UNTURNABLE = new Set<Behaviour>(['nest', 'egg', 'prison', 'tentacle']);

// ——— Numbers by level ———

const hammerCount = (l: number) => 1 + Math.floor((l - 1) / 2);
const hammerDamage = linear(9, 3);
const holyBoltCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const holyBoltPierce = (l: number) => 1 + Math.floor(l / 3);
const holyBoltDamage = linear(12, 5);
/**
 * Zeal as D2's (HOR-5324): calc1's min(par5 + lvl - 1, par6) blows, 2 at its first point to 5 from its fourth, at the D2
 * level a level here is worth; each his weapon's blow (SrcDam 128: his Short Sword's, SHORT_SWORD_BLOW, as Sacrifice's
 * and Smite's), with calc2's +6% damage a point past the fourth (Param4). It swung 2 + level/2 blows of 8 + 3 a level:
 * 6 of 29 at 8, where D2's 5 are 44 each.
 */
const ZEAL_LEVELS = 8;
const zealHits = (l: number) => Math.min(2 + d2Level(Math.min(l, ZEAL_LEVELS), ZEAL_LEVELS) - 1, 5);
const zealDamage = (l: number) => Math.round(SHORT_SWORD_BLOW * (1 + (6 * Math.max(0, d2Level(l, ZEAL_LEVELS) - 4)) / 100));
/**
 * Charge as D2's (HOR-5324): his weapon's blow (SrcDam 128) with calc1's ln34, +100% damage at its first point and +25%
 * a point (Param3, Param4), at the D2 level; its synergies (Vigor's and Might's) come on top. It was 20 + 9 a level, 83
 * at 8, where D2's +575% at 20 points is 152.
 */
const CHARGE_LEVELS = 8;
const chargeDamage = (l: number) => Math.round(SHORT_SWORD_BLOW * (1 + (100 + 25 * (d2Level(l, CHARGE_LEVELS) - 1)) / 100));
const shieldSmite = linear(15, 6);
/**
 * Sacrifice as D2's (HOR-420): skills.txt's +180% damage at its first point and +15% a point after (Param1, Param2) on
 * his weapon's blow, which here is D2's Attack with his Short Sword (attack.ts: weapons.txt ssd 2-7, his 25 Strength's
 * +25%, LIFE_PER_HP times D2's points), at the D2 level a level here is worth (d2Level), past 8 on at +15% a level. It
 * was 28 at level 1 (+11 a level), less than Attack's own 22.5-point blow at Attack's pace: no skill should be weaker
 * than Attack. The price stays this game's (SACRIFICE_COST, SACRIFICE_HOLD).
 */
const SHORT_SWORD_BLOW = 4.5 * 1.25 * 4;
const SACRIFICE_LEVELS = 8;
const sacrificeDamage = (l: number) =>
  Math.round(SHORT_SWORD_BLOW * (1 + (180 + 15 * (d2Level(Math.min(l, SACRIFICE_LEVELS), SACRIFICE_LEVELS) - 1) + 15 * Math.max(0, l - SACRIFICE_LEVELS)) / 100));
/**
 * Vengeance as D2's (HOR-5324): each of fire, cold and lightning its calc1-3's ln12, 70% of the weapon's blow and +6% a
 * point (Param1, Param2), at the D2 level a level here is worth: his weapon's blow (SrcDam 128, SHORT_SWORD_BLOW as
 * Sacrifice's and Smite's) times that, 41 an element at 8 (D2's 184%). Its resist auras' and Salvation's synergies come
 * on top (vengeanceShares). It was 8 + 3 a level, 29 at 8.
 */
const VENGEANCE_LEVELS = 8;
const vengeanceDamage = (l: number) => Math.round((SHORT_SWORD_BLOW * (70 + 6 * (d2Level(l, VENGEANCE_LEVELS) - 1))) / 100);
/**
 * Smite as D2's (HOR-418): his Short Sword's and his Buckler's damage together (weapons.txt ssd 2-7, armor.txt buc 1-3)
 * with his 25 Strength's +25%, and skills.txt's +15% damage and +15% a point on top (Param3, Param4), at the D2 level a
 * level here is worth (d2Level), past 8 on at +15% a level; LIFE_PER_HP times D2's points, as Sacrifice's. At D2's pace
 * too: a bash each time his shield bash (S1, 12 frames at 25 a second) plays through. It was 24 at level 1 (+10 a
 * level) every 1.8 s, a third of what Attack deals in that time, and holding it he all but stopped killing in Act I.
 */
const SMITE_BLOW = (4.5 + 2) * 1.25 * 4;
const SMITE_LEVELS = 8;
const smiteDamage = (l: number) =>
  Math.round(SMITE_BLOW * (1 + (15 + 15 * (d2Level(Math.min(l, SMITE_LEVELS), SMITE_LEVELS) - 1) + 15 * Math.max(0, l - SMITE_LEVELS)) / 100));
const SMITE_TIME = 12 / 25;
const conversionTime = linear(8, 1);
const conversionCap = (l: number) => 1 + Math.floor(l / 3);
const conversionDamage = linear(10, 4);

// The holy auras' reach is D2's at the D2 level (strikeRadius, HOR-5220), as an item's and a monster's are.
const holyFireRadius = (l: number) => strikeRadius('holyFire', auraLevel(l));
// Another unit's holy auras' hits (borneHit), this game's numbers; his own and his gear's are D2's (holyPulse).
const holyFireDamage = linear(6, 4);
const holyFreezeRadius = (l: number) => strikeRadius('holyFreeze', auraLevel(l));
const holyFreezeDamage = linear(3, 3);
const holyShockRadius = (l: number) => strikeRadius('holyShock', auraLevel(l));
const holyShockDamage = linear(5, 5);

/**
 * D2's Holy Fire, Holy Freeze and Holy Shock (skills.txt) give the Paladin's own attacks a passivestat besides their
 * pulse: Param5 times the aura's damage (enms/exms × par5 / 256), as its element. EMin/EMax rise by EMinLev1-5 a level
 * (levels 2-8, 9-16, 17-22, 23-28, 29 on), HitShift 7 halves Holy Fire's, and the synergies are the matching Resist
 * aura's hard points × Param8 and Salvation's × Param7 (EDmgSymPerCalc). Holy Shock's least is 1 (passivecalc1 1).
 */
const HOLY_ATTACK: Record<'holyFire' | 'holyFreeze' | 'holyShock', {
  element: Element;
  min: [number, number[]] | 1;
  max: [number, number[]];
  shift: number;
  times: number;
  resist: AuraId;
  synergy: number;
  salvation: number;
}> = {
  holyFire: { element: 'fire', min: [2, [1, 2, 3, 5, 7]], max: [6, [1, 2, 3, 5, 7]], shift: 7, times: 6, resist: 'resistFire', synergy: 18, salvation: 6 },
  holyFreeze: { element: 'cold', min: [2, [1, 2, 3, 4, 5]], max: [3, [1, 2, 3, 4, 5]], shift: 8, times: 5, resist: 'resistCold', synergy: 15, salvation: 7 },
  holyShock: { element: 'lightning', min: 1, max: [10, [6, 8, 10, 12, 15]], shift: 8, times: 6, resist: 'resistLightning', synergy: 12, salvation: 4 },
};
/**
 * A holy aura's pulse as D2 1.14d's (HOR-8039), on each monster around him every AURA_PULSE: skills.txt's EMin-EMax at
 * its D2 level `d2` (EMinLev1-5 a level, HitShift 7 halving Holy Fire's), times its synergies (holySynergy: the
 * matching Resist aura's and Salvation's hard points, EDmgSymPerCalc) and gear's +% to its element's skill damage
 * (Player.elementOwn: D2's passive_fire/cold_ltng_mastery), LIFE_PER_HP times D2's points as the horde's life is. D2's
 * pulse takes nothing else: not Energy, not Might or Fanaticism, not his weapon. It took his whole pool on one curve
 * for all three (6 + 4, 3 + 3 and 5 + 5 a level), each second: at level 5 a Holy Shock of 25 times his pool where D2's
 * is 1-156 (79).
 */
export function holyPulse(player: Player, id: keyof typeof HOLY_ATTACK, d2: number, synergy = holySynergy(player, id)) {
  const a = HOLY_ATTACK[id];
  const scale = 2 ** a.shift / 256;
  const min = a.min === 1 ? 1 : d2Elemental(a.min, d2);
  const max = d2Elemental(a.max, d2);
  return ((min + max) / 2) * scale * synergy * (1 + (player.elementOwn?.[a.element] ?? 0)) * LIFE_PER_HP;
}
/** skills.txt's EMin/EMax at a D2 level: the base, and each level past the first its bracket's EMinLev. */
const d2Elemental = ([base, per]: [number, number[]], level: number) => {
  let d = base;
  for (let l = 2; l <= level; l++) d += per[l <= 8 ? 0 : l <= 16 ? 1 : l <= 22 ? 2 : l <= 28 ? 3 : 4];
  return d;
};
/**
 * What a holy aura's synergies make of its damage (HOR-2068): skills.txt EDmgSymPerCalc, the matching Resist aura's
 * hard points × Param8 and Salvation's × Param7, as D2's hard points (a level here is 4 of them). D2 raises the aura's
 * elemental damage with it, so its pulse and what it adds to his attacks alike: Holy Fire +18% and +6% a point, Holy
 * Freeze +15% and +7%, Holy Shock +12% and +4%. A merc's or another unit's aura has no hard points of his: 1.
 */
export function holySynergy(player: Player, id: keyof typeof HOLY_ATTACK, levels = auraLevels(player)) {
  const a = HOLY_ATTACK[id];
  const hard = (aura: AuraId) => auraLevel(hardLevel(player, aura, levels[aura] ?? 0));
  return 1 + (hard(a.resist) * a.synergy + hard('salvation') * a.salvation) / 100;
}
/**
 * What `id` at `level` (learned and +skills) adds to his attacks, its average in D2's points: its damage at the D2
 * level (`d2`, auraLevel's of `level` unless an item's own is given), raised by its synergies at their hard points
 * (holySynergy), times Param5.
 */
export function holyAttack(player: Player, id: keyof typeof HOLY_ATTACK, level: number, levels = auraLevels(player), d2 = auraLevel(level)) {
  if (!level) return 0;
  const a = HOLY_ATTACK[id];
  const scale = (holySynergy(player, id, levels) * 2 ** a.shift) / 256;
  const min = a.min === 1 ? 1 : d2Elemental(a.min, d2) * scale;
  const max = d2Elemental(a.max, d2) * scale;
  return (a.times * (min + max)) / 2;
}

/**
 * What his holy auras (his own, or gear's on any class) add to every attack, by element (items.ts attackAdds). An item's
 * that holds over his own adds D2's at the item's own level (HOR-5261: Dragon's level 14 Holy Fire, Ice's level 18 Holy
 * Freeze), not at its share of the aura's 5 levels here, D2's 16 and 20: 17% and 19% more than D2's.
 */
function holyAttacks(player: Player, levels: Auras['levels']) {
  let added: Partial<Record<Element, number>> | null = null;
  for (const id of Object.keys(HOLY_ATTACK) as (keyof typeof HOLY_ATTACK)[]) {
    const level = levels[id] ?? 0;
    const amount = holyAttack(player, id, level, levels, gearAuraD2(player, id, level) ?? auraLevel(level));
    if (amount > 0) (added ??= {})[HOLY_ATTACK[id].element] = amount;
  }
  return added;
}
const convictionRadius = (l: number) => strikeRadius('conviction', auraLevel(l));
export const thornsShare = linear(0.6, 0.4);

// ——— His defensive kit, by skills.txt (HOR-176) ———
// Holy Shield, the resist auras, Salvation, Prayer and Vigor go by D2's own numbers at the D2 level a level here is
// worth (gearHooks.ts d2Level: an aura's 5 levels are D2's 4, 8, 12, 16 and 20 hard points, Holy Shield's 8 are 3 to
// 20). The field hits for D2's share of the hero's life (difficulty.ts), so D2's own answers to it fit; the old tuned
// numbers were a fraction of them (Resist Fire took 12% off a level, where D2's at 4 points is 85% resistance).

/** skills.txt's ln: `base` at level 1 and `perLevel` more each level past it. */
const ln = (base: number, perLevel: number, level: number) => base + perLevel * (level - 1);
/** skills.txt's dm: from `min` toward `max` with diminishing returns, 110·level/(level + 6)% of the way, whole. */
const dm = (min: number, max: number, level: number) =>
  min + Math.floor(((max - min) * Math.floor((110 * level) / (level + 6))) / 100);
const D2_FPS = 25;
const auraLevel = (l: number) => d2Level(l, AURA_LEVELS);
const shieldLevel = (l: number) => d2Level(l, SHIELD_LEVELS);
/** Holy Shield's levels here (its maxLevel). */
const SHIELD_LEVELS = 8;
/** Holy Shield: lasts par1 + par2 a level frames (750 and 625: 30 s, +25 s a level). */
const shieldDuration = (l: number) => ln(750, 625, shieldLevel(l)) / D2_FPS;
/** Holy Shield: +% to the shield's Chance to Block, dm56 (10% to 40%). */
const shieldBlock = (l: number) => dm(10, 40, shieldLevel(l));
/** Holy Shield: +% Defense, ln34 (25%, +15% a level), and +15% (par8) a level of Defiance. */
const shieldDefense = (l: number, defiance: number) => ln(25, 15, shieldLevel(l)) + 15 * auraLevel(defiance);
/**
 * What +% Defense takes off his damage: +40% is 1%, HOR-164's first mapping of Enhanced Defense. Gear's is each item's
 * own now (items.ts enhancedDefenseReduction, HOR-312); his raises every piece's defense at once, which no one item's
 * curve stands for.
 */
const DEFENSE_PER_REDUCED = 40;
/**
 * Resist Fire, Cold and Lightning: dm34 (35% to 150%) at the level gear's +skills put them at, and +1% to the element's
 * Maximum Resist a hard point (aurastat2 `skill('Resist Fire'.blvl)`, HOR-755): only the levels he learned raise it,
 * as D2's blvl counts the points spent and no +skills.
 */
const resistOf = (l: number) => (l ? dm(35, 150, auraLevel(l)) : 0);
const maxResistOf = (l: number) => auraLevel(l);
/**
 * A passive's hard points at `level`: what he learned, without what gear, a Skill shrine, Battle Command or a tree's
 * picks add (upgrades.ts passiveBonus, of the Defensive Auras' tree here), and at least 1 since +skills need a point.
 */
function hardLevel(player: Player, id: AuraId, level: number) {
  if (!(level > 0)) return 0;
  const bonus = Math.max(0, player.allSkills + player.treeSkills[2] + (player.skillLevels?.[id] ?? 0));
  return Math.max(1, level - bonus);
}
/**
 * Conviction as D2's (HOR-449): -min(ln34, 150)% fire, cold and lightning resistance (Param3 30, +Param4 5 a level), 45%
 * at his level 1 to 125% at 5, a fifth of it on an immune (combat.ts resistance). It made monsters take 10% (+5% a
 * level) more of every damage, and broke every immunity. D2's -Defense (dm56, 40% to 100%) has nothing to lower here:
 * every blow lands.
 */
export const convictionResist = (l: number) => (l ? Math.min(150, ln(30, 5, auraLevel(l))) : 0);
/** Conviction holds a monster this long after it steps out of the aura. */
const CONVICTION_HOLD = 0.2;
/** Salvation: dm34 (50% to 120%) to all three, without raising their maximum. */
const salvationOf = (l: number) => (l ? dm(50, 120, auraLevel(l)) : 0);
/**
 * Prayer: heals its edns every perdelay (50 frames, 2 s): 2 at level 1, +1 a level to 16, +2 to 22, and so on
 * (EMinLev1-5: 1, 1, 2, 2, 3). LIFE_SCALE times that over 2 s is the same number in life a second here.
 */
const prayerHeal = (l: number) => {
  const level = auraLevel(l);
  const steps: [number, number][] = [[8, 1], [16, 1], [22, 2], [28, 2], [Infinity, 3]];
  let heal = l ? 2 : 0;
  let from = 1;
  for (const [to, per] of steps) {
    heal += Math.max(0, Math.min(level, to) - from) * per;
    from = to;
  }
  return heal;
};
const PRAYER_PERIOD = 50 / D2_FPS;
export const prayerRegen = (l: number) => (prayerHeal(l) * LIFE_SCALE) / PRAYER_PERIOD;
/** Vigor: +% velocity, dm56 (7% to 50%). */
const vigorOf = (l: number) => (l ? dm(7, 50, auraLevel(l)) : 0);
/**
 * Vigor at the most gear's +skills take it (its card's "up to"): dm has no stop here, so past its 50% at D2 level 60
 * (level 15 here) it creeps on, but its 110·level/(level + 6) never reaches 110: +53% at most (HOR-3920).
 */
const VIGOR_MOST = dm(7, 50, 1e9);

// Aura passives, per level.
/**
 * Blessed Aim's critical strike (HOR-745): its Attack Rating, ln34 75 +15 at the D2 level, through the game's 6% a 75%
 * (druid.ts CRIT_PER_ATTACK_RATING's), no more than 40%: D2's hit chance stops at 95%.
 */
export const blessedAim = (l: number) => (l > 0 ? Math.min(0.4, (0.06 * ln(75, 15, d2Level(l, 5))) / 75) : 0);
// Poison and chill on him wear off this much faster: Cleansing both, Resist Cold and Salvation the chill.
const CLEANSING = 0.3;
const COLD_RECOVERY = 0.2;
const SALVATION_RECOVERY = 0.1;
/**
 * Meditation's Faster Cast Rate (HOR-1151): D2's own job, its mana recovery (overdrive.ts MEDITATION_REGEN, 375% to
 * 775%), turned into Faster Cast Rate as gear's Regenerate Mana is (itemStats.ts MANA_CAST_RATE) at a quarter of its
 * rate, into her one total: 23% at its first level and 48% at its fifth, 21% and 32% faster alone. It was a haste of its
 * own outside the pool (HOR-745, 1.22 to 1.43 times as often), which did nothing once the stack reached the cap.
 * Gear's rate whole would put the fifth level at the cap alone (194%): a Regenerate Mana roll is 4% to 15% (D2's).
 */
const MEDITATION_SHARE = 0.25;
/** itemStats.ts MANA_CAST_RATE.manarecoverybonus, written here as itemStats.ts reads the classes (tests/paladin.test.ts holds them equal). */
export const REGENERATE_MANA_FCR = 0.25;
const meditationFcr = (l: number) => MEDITATION_REGEN(l) * REGENERATE_MANA_FCR * MEDITATION_SHARE;
/** What Meditation alone makes skills recharge faster, in percent (fcr.ts fcrSpeed). */
const meditationHaste = (l: number) => pct(1 - fcrSpeed(meditationFcr(l)));
/**
 * Might's and Fanaticism's damage on D2's own curves at the D2 level (HOR-1108), as HOR-745 put Fanaticism's speed on
 * its: Might's aurastatcalc1 ln34 (+40% at its first point, +10% a point), Fanaticism's passivecalc1 ln56 (the
 * Paladin's own +50%, +17% a point): +70% and +101% at their first level, +230% and +373% at their fifth. HOR-1108 took
 * half of D2's (AURA_DAMAGE 0.5), the share of D2's curve the Barbarian's Axe Mastery kept then; HOR-5324 gives them
 * D2's whole, as the masteries' own share was found off D2 (HOR-5249).
 */
const AURA_DAMAGE = 1;
export const mightDamage = (l: number) => (l > 0 ? (AURA_DAMAGE * ln(40, 10, auraLevel(l))) / 100 : 0);
const fanaticDamage = (l: number) => (l > 0 ? (AURA_DAMAGE * ln(50, 17, auraLevel(l))) / 100 : 0);
/**
 * Concentration's damage on D2's curve as Might's and Fanaticism's (HOR-1155): aurastatcalc1 ln34, +60% at its first
 * point and +15% a point, at AURA_DAMAGE of D2's: +52% at its first level, +172% at its fifth. D2's is +% damage
 * (damagepercent), which raises his blows (physical). It was +10% magic a level (+50% at 5), off D2's curve as Might
 * was before HOR-1108, and nothing for his blows.
 */
export const concentrationDamage = (l: number) => (l > 0 ? (AURA_DAMAGE * ln(60, 15, auraLevel(l))) / 100 : 0);
/**
 * The share of Concentration's +% damage Blessed Hammer's magic takes (HOR-1389). D2's is skills.txt's Param1,
 * "Concentration influence in 8ths", 4 (D2MOO SKILLS_GetConcentrationDamageBonus, read by SrvDo073 BlessedHammer
 * alone): half. It took all of it while Concentration stood at half of D2's (AURA_DAMAGE); with D2's whole curve
 * (HOR-5324) it takes D2's half, so the hammers deal what they did. No other spell takes any: Holy Bolt, Fist of the
 * Heavens' bolts and the holy blasts are untouched by it, as in D2.
 */
export const CONCENTRATION_HAMMER = 0.5;
/**
 * Blessed Hammer's magic power (and Zakarum's Hand's, its evolution): `power`'s, times its share of his Concentration,
 * as D2's missile multiplies its damage by it (D2MOO SKILLS_GetConcentrationDamageBonus, read by SrvDo073 BlessedHammer;
 * HOR-8669, the owner, 26 Nov: the skills players skip made wanted). It was added to the magic pool beside Energy's and
 * gear's, so the hammers dealt what they had before D2's whole Concentration (HOR-5324): at depth a hammer hit for about
 * 1% of his Smite, and live's T100 board took Blessed Hammer in 15% of Paladin runs. Its option's share goes with it
 * (HOR-2581: Bloodrush, Momentum, Steadfast; auraMods).
 */
const hammerPower = (w: Caster) => {
  const a = aurasOf(w.player);
  const concentration = concentrationDamage(a.levels.concentration ?? 0) * a.concentration * CONCENTRATION_HAMMER;
  return power(w, 'magic', true) * (1 + concentration) * spellMore(w);
};
/**
 * Concentration as his spells' multiplier (HOR-9203; the owner, 6 Dec: "yes, go with 8%"): Blessed Hammer, Zakarum's
 * Hand and Fist of the Heavens deal 8% more a level of it, gear's +skills in, as the Sorceress's masteries multiply her
 * trees (sorceress.ts firePower, coldPower, lightningPower; HOR-9182). Ours, not D2's: D2's Hammerdin stands on
 * Concentration's half (CONCENTRATION_HAMMER) and Blessed Hammer's synergies, which left his hammers at about a quarter
 * of the Zealot's kills at depth (2026-12-06-hammerdin.md). Its options' share (Bloodrush, Momentum, Steadfast) stays
 * on the half alone, as measured. Nothing grows with the tier.
 */
export const CONCENTRATION_MORE = 0.08;
/** The % more Concentration at level `l` gives his hammers and Fist of the Heavens, as its card says it. */
export const concentrationMore = (l: number) => Math.round(CONCENTRATION_MORE * 100 * l);
const spellMore = (w: Caster) => 1 + CONCENTRATION_MORE * (aurasOf(w.player).levels.concentration ?? 0);
/** Fanaticism's attack rate, dm 10 → 40 at the D2 level (HOR-745), as her cooldowns' haste. */
export const fanaticism = (l: number) => (l > 0 ? 1 + diminishing(10, 40, d2Level(l, 5)) / 100 : 1);
// Redemption: monsters slain this close to him may heal him (a chance a level), this much each.
const REDEMPTION_RADIUS = 160;
const REDEMPTION_CHANCE = 0.2;
const REDEMPTION_HEAL = 3;
// Its healing overlay on him shows at most this often, however many fall at once.
const REDEMPTION_GLOW = 0.4;
// A share as a whole percentage, for the cards.
const pct = (share: number) => Math.round(share * 100);

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() hands it on, read by cast() and by the skill's `damage` for the character screen alike.
// His weapon blows go through strike() (critStrike: Blessed Aim's critical strike); his spells, hammers and bolts
// through damageEnemy(), damageArea() and shoot(), which never crit. His auras are passives: those that strike on
// their own (Holy Fire, Holy Freeze, Holy Shock, Sanctuary) have a passive's `damage`, at his aura level (auraLevels).
// The three holy auras' pulses, his own and his gear's round him (holyPulse): D2's at the D2 level, his own aura's
// (auraLevel) or an item's own where it holds over his (gearAuraD2, as holyAttacks reads it).
const holyHit = (id: keyof typeof HOLY_ATTACK) => (w: Caster, l: number) => holyPulse(w.player, id, gearAuraD2(w.player, id, l) ?? auraLevel(l));
const holyFireHit = holyHit('holyFire');
const holyFreezeHit = holyHit('holyFreeze');
const holyShockHit = holyHit('holyShock');
/** Another unit's (BORNE_PULSE): this game's curve on its bearer's pool, as before HOR-8039. */
const borneHit = {
  holyFire: (w: Caster, l: number) => holyFireDamage(l) * power(w, 'fire') * holySynergy(w.player, 'holyFire'),
  holyFreeze: (w: Caster, l: number) => holyFreezeDamage(l) * power(w, 'cold') * holySynergy(w.player, 'holyFreeze'),
  holyShock: (w: Caster, l: number) => holyShockDamage(l) * power(w, 'lightning') * holySynergy(w.player, 'holyShock'),
};
const sanctuaryHit = (w: Caster, l: number) => sanctuaryDamage(l) * power(w, 'magic');
/** Sanctuary hurts what's in it this often (repel). */
const SANCTUARY_EVERY = 0.5;
/** An item's Sanctuary pulses at D2's rate (HOR-5884): skills.txt perdelay 50 frames. */
export const D2_SANCTUARY_EVERY = 50 / 25;
/** An aura's `damage`: its hit at his level of it, on everything around him once a pulse. */
const auraDamage =
  (id: AuraId, element: Element, hit: (w: Caster, l: number) => number, every: number, per: string) =>
  (w: Caster) => {
    const level = auraLevels(w.player)[id];
    return level ? { level, element, damage: { min: hit(w, level), rate: 1 / every, per } } : null;
  };
// His spells (Blessed Hammer, Holy Bolt, Fist of the Heavens and their evolutions) read their element's pool as the
// casters' do, gear's +% skill damage multiplied apart from Energy's share (power's `spell`, combat.ts elementPool,
// HOR-9175); his weapon skills keep the one sum.
const hammerHit = (w: Caster, l: number) => hammerDamage(l) * hammerPower(w);
/** What a blessed hammer adds against the undead, and against demons (missiles.txt blessedhammer dParam1, dParam2: 50%). */
export const HAMMER_BANE = 0.5;
const holyBoltHit = (w: Caster, l: number) => holyBoltDamage(l) * power(w, 'magic', true);
// His weapon skills strike with D2's recipe (HOR-6337, weaponRecipe.ts): his weapon on one percentage sum, each skill's
// own +% at its D2 level from skills.txt (Zeal's calc2 +6% a point past 4, Charge 100 +25, Sacrifice 180 +15), its
// synergies at D2's value; the game's evolutions are their source at 20 points. The elements gear and his holy auras add
// ride each skill's blow before the recipe, as today (WeaponPart.old); Vengeance's and Rusthandle's own fire, cold and
// lightning keep today's model, and Smite and Alma Negra their blow (D2's strike with the shield).
const at = (w: Caster, l: number, maxLevel: number) => d2SkillLevel(w, l, maxLevel);
/** Zeal's calc2: +6% a point past the fourth (Param4). */
const zealPercent = (d2: number) => (6 * Math.max(0, d2 - 4)) / 100;
const zealHit = (w: Caster, l: number) => weaponHit(w, { percent: zealPercent(at(w, l, ZEAL_LEVELS)), old: zealDamage(l) });
const chargeHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(100, 25, at(w, l, CHARGE_LEVELS)), old: chargeDamage(l) });
/** Charge's blow at the end of the dash, half again its hits on the way. */
const CHARGE_BLOW = 1.5;
/** Holy Shield's (and Exile's) blessed shield smiting what it blocked for `smite`. */
const smiteBackHit = (w: Caster, smite: number) => smite * power(w, 'magic');
/** Smite's blow; `shield` is SHIELD_SMITE while Holy Shield is up. */
/** Smite keeps today's blow (the owner, 4 Nov): D2's strikes with the shield, never the weapon. */
const smiteHit = (w: Caster, l: number, shield = 1) => smiteDamage(l) * attackPower(w, 'physical') * shield;
const sacrificeHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(180, 15, at(w, l, SACRIFICE_LEVELS)), old: sacrificeDamage(l) });
/**
 * Vengeance's blow before its elements: its synergies go in as it's cast (power() only reads them while it casts, and
 * the blow lands after the swing); each element's attack power goes in as it lands (vengeancePart). Salvation's raise
 * all of it; each resist aura's its own element's part alone (vengeanceShares).
 */
const vengeanceBlow = (w: Caster, l: number) => vengeanceDamage(l) * (w.synergy ?? 1);
/**
 * What each of Vengeance's parts takes of its synergies of one part (HOR-1041), in VENGEANCE_ELEMENTS' order: D2's
 * calc1 (fire) Resist Fire's, calc2 (cold) Resist Cold's, calc3 (lightning) Resist Lightning's.
 */
const vengeanceShares = (w: Caster) => VENGEANCE_ELEMENTS.map((element) => partSynergy(w, element));
/** One of a Vengeance blow's three parts, `blow` (vengeanceBlow, half beside the struck) as `element`. */
const vengeancePart = (w: Caster, blow: number, element: Element) => blow * attackPower(w, element);
/**
 * Vengeance's weapon blow under its elements (HOR-5087): D2 1.14d's strikes with the weapon's physical damage and adds
 * each element as a share of it, where ours dealt the elements alone. His plain Attack's blow (SHORT_SWORD_BLOW, as
 * attack.ts attackHit deals it), on the monster struck alone, with no synergy: D2's raise the elements only.
 */
const vengeanceWeapon = (w: Caster) => weaponHit({ player: w.player, synergy: 1, source: (w as Partial<Pick<World, 'source'>>).source } as Caster, { percent: 0, synergy: 0, old: SHORT_SWORD_BLOW });
const VENGEANCE_ELEMENTS: Element[] = ['fire', 'cold', 'lightning'];
/** Vengeance's synergies, Rusthandle's too: each resist aura its own element's part alone (skills.txt calc1-3, HOR-1041); Salvation all three. */
const VENGEANCE_SYNERGIES = [
  { from: 'resistFire', perLevel: 10, part: 'fire' },
  { from: 'resistCold', perLevel: 10, part: 'cold' },
  { from: 'resistLightning', perLevel: 10, part: 'lightning' },
  { from: 'salvation', perLevel: 2 },
] as const satisfies readonly { from: string; perLevel: number; part?: Element }[];
/** Sacrifice's synergies, Bloodrise's too: Redemption and Fanaticism (skills.txt EDmgSymPerCalc). */
const SACRIFICE_SYNERGIES = [{ from: 'redemption', perLevel: 15 }, { from: 'fanaticism', perLevel: 5 }] as const;
const zakarumHit = (w: Caster, l: number) => 40 * hammerPower(w) * evolvedScale('hammerOfZakarum', l);
// D2 gives each its own synergy (HOR-1041): the sky bolt Holy Shock's (skills.txt EDmgSymPerCalc), the holy bolts Holy
// Bolt's (missiles.txt fistoftheheavensbolt).
const fistBolt = (w: Caster, l: number) => 110 * power(w, 'lightning', true) * partSynergy(w, 'lightning') * evolvedScale('fistOfTheHeavens', l) * spellMore(w);
const fistHolyBolt = (w: Caster, l: number) => 30 * power(w, 'magic', true) * partSynergy(w, 'magic') * evolvedScale('fistOfTheHeavens', l) * spellMore(w);
/** The holy bolts each sky bolt sends out, the evolution's, D2's level 20. */
const FIST_BOLTS = 8;
/** missiles.txt fistoftheheavensbolt's magic, its EMin 40 and Emax 50 and their rises a level (6, 10, 16, 32, 48 each), summed. */
const fistHolyD2 = (d2: number) => d2SkillDamage(90, [12, 20, 32, 64, 96], 8, Math.max(1, d2));
/**
 * An item's Fist of the Heavens at D2 level `d2` (HOR-5261: Hand of Blessed Light's level 4 proc, Goldstrike Arch's 7):
 * gearSkills.ts castAt deals its sky bolt's skills.txt columns at `d2` over at 20 (d2LevelScale), on the holy bolts as
 * well. They're missiles.txt fistoftheheavensbolt's, their own curve: `holy` takes theirs instead. And D2 sends
 * skills.txt calc4's holy bolts from each strike, 6 and 1 a level (D2MOO MISSMODE_SrvHit22_FistOfTheHeavensDelay), 25
 * at 20: `bolts` is the evolution's 8 as that.
 */
export function gearFist(d2: number) {
  const sky = d2LevelScale('fistOfTheHeavens', d2);
  return {
    sky,
    holy: fistHolyD2(d2) / fistHolyD2(20),
    bolts: Math.max(1, Math.round((FIST_BOLTS * (5 + Math.max(1, d2))) / 25)),
  };
}
/**
 * Passion's blow, above maxed Zeal's 29 as an evolution should be (HOR-1108: it was 26); PASSION_CLEAVE of it goes to the
 * monsters beside its target, as the Barbarian's Frenzy sweeps (barbarian.ts sweep).
 */
const PASSION_BLOW = 36;
const PASSION_CLEAVE = 0.15;
const passionHit = (w: Caster, l: number) => weaponHit(w, { percent: zealPercent(at(w, l, 1)), old: PASSION_BLOW * evolvedScale('fanaticZeal', l) });
/**
 * Herald of Zakarum's blow: 60 when maxed Charge's was 83, risen with Charge's own to D2's 152 (HOR-5324), so the
 * evolution keeps its lead on a boss (HOR-387); its bursts are its own.
 */
const HERALD_BLOW = Math.round((60 * 152) / 83);
const heraldHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(100, 25, at(w, l, 1)), old: HERALD_BLOW * evolvedScale('holyCharge', l) });
const heraldBurst = (w: Caster, l: number) => 45 * power(w, 'magic') * evolvedScale('holyCharge', l);
/** Herald of Zakarum's charges a cast. */
const HERALD_CHARGES = 3;
const exileSmite = (l: number) => 40 * evolvedScale('exile', l);
const exileBlast = (w: Caster, l: number) => 50 * power(w, 'magic') * evolvedScale('exile', l);
/** Rusthandle's blow (HOR-2288), each of its three parts: above maxed Vengeance's 41 (29 before HOR-5324), as an evolution's, and the more as an Avenger's elements reach monsters through Conviction alone. */
const RUST_BLOW = 75;
/** The monsters in reach Rusthandle's blows go round, the toughest first. */
const RUST_TARGETS = 4;
/** As vengeanceBlow: its synergies go in as it's cast, its elements' attack power as each part lands. */
const rustBlow = (w: Caster, l: number) => RUST_BLOW * (w.synergy ?? 1) * evolvedScale('rusthandle', l);
/**
 * Alma Negra's bash (HOR-2290): Smite's, at its maximum and past it on Smite's own curve with gear's +skills (softScale
 * reads `level` 1 plus them), not evolvedBoost's 15% a level, so a boss alone takes what Smite gave it. Its 20% more
 * from evolvedBoost raised the Smiter's boss damage a fifth (5.3× to 6.4× the Hell median).
 */
const ALMA_BLOW = smiteDamage(SMITE_LEVELS);
/** Its shockwave's share of the bash on each monster around the one bashed, and how far it reaches from it. */
const ALMA_WAVE = 0.2;
const ALMA_RADIUS = 75;
const almaHit = (w: Caster, l: number, shield = 1) => smiteDamage(SMITE_LEVELS + l - 1) * attackPower(w, 'physical') * shield;
/** Its sweep's share of the blow on each monster beside the one struck. */
const BLOOD_SWEEP = 0.3;
/**
 * Sacrifice's recharge, Bloodrise's too: D2's Sacrifice is a swing of his Attack (skills.txt anim A1) at the weapon's
 * speed, as often as Attack: his short sword's 15 frames at 25 a second (attack.ts STARTING_WEAPONS, attackTime; not
 * imported, as attack.ts comes back round to the kits), HOR-5249. It waited 1.6 s at level 1 and 0.96 s at 8.
 */
const SACRIFICE_RECHARGE = 15 / 25;
const sacrificeRecharge = () => SACRIFICE_RECHARGE;
const bloodHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(180, 15, at(w, l, 1)), old: sacrificeDamage(SACRIFICE_LEVELS + l - 1) });

// ——— Auras ———

type AuraId =
  | 'might'
  | 'holyFire'
  | 'holyFreeze'
  | 'holyShock'
  | 'concentration'
  | 'fanaticism'
  | 'conviction'
  | 'thorns'
  | 'blessedAim'
  | 'vigor'
  | 'defiance'
  | 'prayer'
  | 'resistFire'
  | 'resistCold'
  | 'resistLightning'
  | 'salvation'
  | 'cleansing'
  | 'meditation'
  | 'redemption'
  | 'sanctuary';

/** Each aura's states.txt overlays, and whether overlay.txt draws it behind him (PreDraw). */
type AuraArt = { name: string; behind: boolean }[];
const pair = (front: string, back: string): AuraArt => [
  { name: back, behind: true },
  { name: front, behind: false },
];
const AURA_ART: Record<AuraId, AuraArt> = {
  might: pair('aura_might_front', 'aura_might_back'),
  holyFire: pair('aura_holyfire_front', 'aura_holyfire_back'),
  holyFreeze: [{ name: 'holyfreeze', behind: true }],
  holyShock: pair('holyshockfront', 'holyshockback'),
  concentration: pair('concentrationfront', 'concentrationback'),
  fanaticism: pair('fanaticismfront', 'fanaticismback'),
  // convictionfront has no file in D2; the aura is its back half.
  conviction: [{ name: 'convictionback', behind: true }],
  vigor: pair('staminafront', 'staminaback'),
  defiance: pair('aura_defiance_front', 'aura_defiance_back'),
  thorns: pair('aura_thorns_front', 'aura_thorns_back'),
  blessedAim: pair('blessedaimfront', 'blessedaimback'),
  prayer: pair('aura_prayer_front', 'aura_prayer_back'),
  // The resist auras' states (resistfire, resistcold, resistlight) have one overlay each, drawn behind him; Salvation's
  // (resistall) is a pair.
  resistFire: [{ name: 'aura_resistfire', behind: true }],
  resistCold: [{ name: 'aura_resistcold', behind: true }],
  resistLightning: [{ name: 'aura_resistlight', behind: true }],
  salvation: pair('aura_resistall_front', 'aura_resistall_back'),
  cleansing: pair('cleansingfront', 'cleansingback'),
  // meditationback and redemptionfront have no file in D2: Meditation is its front half, Redemption its back.
  meditation: [{ name: 'meditationfront', behind: false }],
  redemption: [{ name: 'redemptionback', behind: true }],
  // Both of Sanctuary's halves are PreDraw.
  sanctuary: [
    { name: 'sanctuaryback', behind: true },
    { name: 'sanctuaryfront', behind: true },
  ],
};

/** Aura levels, recorded on the player by the passives' apply(). */
interface Auras {
  levels: Partial<Record<AuraId, number>>;
  /** Raised most recently last: between equal levels, the newest is the one drawn. */
  raised: AuraId[];
  /** What each resist aura has added to its element's maximum resistance, from its hard points (resistAura). */
  maxResist: Partial<Record<AuraId, number>>;
  /**
   * The level of each aura that's his own (his passive's or his gear's), as far as raise() has seen it, and the strongest
   * lift from another unit (lift): a skill modifier is his option on his own aura, never on the mercenary's (ownsAura).
   */
  own: Partial<Record<AuraId, number>>;
  others: Partial<Record<AuraId, number>>;
  /** The share of Concentration his option leaves it now (auraMods), which Blessed Hammer's magic takes too (hammerPower). */
  concentration: number;
}
const auras = new WeakMap<Player, Auras>();
// Kept and put back around a gear preview (offHero.ts, HOR-8019): its passives' counts, which the preview's syncs move.
keepPlainOffHero('paladin', auras);

function aurasOf(player: Player) {
  let a = auras.get(player);
  if (!a) {
    a = { levels: {}, raised: [], maxResist: {}, own: {}, others: {}, concentration: 1 };
    auras.set(player, a);
  }
  return a;
}

/** An aura passive at level `to` (HOR-386: learned and gear's +skills); returns it. */
function raise(player: Player, id: AuraId, to: number) {
  const a = aurasOf(player);
  const from = a.levels[id] ?? 0;
  if (to > 0) a.levels[id] = to;
  else delete a.levels[id];
  if (to > from) a.raised = [...a.raised.filter((r) => r !== id), id];
  // His own level: this one when it's above another unit's lift; under it, his own is no more than it was (ownsAura).
  const own = to > (a.others[id] ?? 0) ? to : Math.min(a.own[id] ?? 0, to);
  if (own > 0) a.own[id] = own;
  else delete a.own[id];
  // His holy auras' damage on his attacks shows at once, on the character screen too, not from the run's next frame.
  keepAttackAdds(player, auraLevels(player));
  return to;
}

// ——— Auras from elsewhere: gear's and other units' (HOR-171, HOR-1691) ———
// An aura can come from a source other than his passives, for any class: an item's (Azurewrath's "Level 12 Sanctuary
// Aura When Equipped"), centred on the hero who wears it, or a unit's beside her (the Desert Mercenary's, HOR-179),
// centred on him. His upkeep runs them, started by the first source, as D2's party auras do:
//  - Those that strike (Holy Fire, Holy Freeze, Holy Shock, Conviction, Sanctuary) strike round their centre, with the
//    source's caster's power; a monster within two of one kind takes the strongest's alone. An item's reaches D2's
//    radius at its D2 level (strikeRadius, HOR-5196); his own and his hired one's, the Paladin's.
//  - The rest lift the hero while she stands within the aura's D2 radius of its centre (skills.txt aurarangecalc): the
//    passive's apply() puts her at the source's level (Player.auraLifts, upgrades.ts syncPassives), as his own does.
//  - None stacks: her own, her gear's and another source's, the highest level counts, as D2 never lets an aura stack on
//    itself. A lift carries no hard points: a resist aura from elsewhere raises no Maximum Resist, and leaves his own
//    points' (resistMax).

const isAura = (id: string): id is AuraId => Object.hasOwn(AURA_ART, id);
/** Every aura's maxLevel here. */
const AURA_LEVELS = 5;

/** An aura from somewhere other than the hero's own passives (HOR-1691). */
export interface AuraSource {
  /** What it's centred on: the unit bearing it, read every frame as it moves (the hero herself for her gear's). */
  centre: { x: number; y: number };
  /** The Paladin's aura id ('might', 'holyFreeze'...); one he has no passive for does nothing. */
  id: string;
  /** This game's level, of an aura's 5 (past it with +skills). */
  level: number;
  /**
   * An item's aura: its own D2 level (Infinity's 12), which a striking aura's D2 radius goes by (strikeRadius,
   * HOR-5196). Unset, it strikes within the Paladin's own radius at `level`.
   */
  d2Level?: number;
  /** Whose power its strikes deal with: the bearer's, as he casts; the hero's where unset. */
  caster?: Caster;
}

/** A D2 subtile on the floor, in world units (monsterAuras.ts, lighting.ts). */
const SUBTILE = 16 * Math.SQRT2;
/**
 * The auras that lift whoever stands near their centre, and their reach: skills.txt aurarangecalc ln12 (Param1, +Param2
 * a level) at the D2 level, in subtiles. Redemption's redeems the slain round its bearer, which a lift onto her can't
 * do, so only her gear's lifts her with it.
 */
const LIFT_RANGE: Partial<Record<AuraId, [number, number]>> = {
  might: [16, 2],
  blessedAim: [16, 2],
  thorns: [16, 2],
  concentration: [16, 2],
  fanaticism: [11, 1],
  prayer: [16, 2],
  defiance: [16, 2],
  vigor: [16, 3],
  meditation: [16, 2],
  resistFire: [16, 2],
  resistCold: [16, 2],
  resistLightning: [16, 2],
  salvation: [16, 2],
  cleansing: [16, 2],
  redemption: [16, 0],
};
const lifts = (id: AuraId) => Object.hasOwn(LIFT_RANGE, id);
/**
 * The auras that strike, and their reach: skills.txt aurarangecalc ln12 at the D2 level, in subtiles, as monsterAuras.ts
 * reads them: Conviction 20, Holy Fire, Holy Freeze and Holy Shock 6 +1 a level. An item's goes by its own D2 level
 * (HOR-5196: Infinity's Conviction on the mercenary reached 180 where D2's reaches 452); his own and the Desert
 * Mercenary's by auraLevel (HOR-5220: his were made-up reaches under half of D2's, 70 to 210). Sanctuary's 5 +1 a level
 * is an item's alone (HOR-5884: Lawbringer's 18 reached about 90, D2's 498); his own keeps sanctuaryRadius.
 */
const STRIKE_RANGE: Partial<Record<AuraId, [number, number]>> = {
  conviction: [20, 0],
  holyFire: [6, 1],
  holyFreeze: [6, 1],
  holyShock: [6, 1],
  sanctuary: [5, 1],
};
/** How far aura `id` at D2 level `d2` strikes from its bearer, in world units; 0 for one STRIKE_RANGE lacks. */
export const strikeRadius = (id: string, d2: number) =>
  isAura(id) && STRIKE_RANGE[id] ? ln(...STRIKE_RANGE[id], Math.max(1, d2)) * SUBTILE : 0;
/** How far an aura at `level` lifts her from its centre, in world units. */
export const liftRadius = (id: string, level: number) =>
  isAura(id) && LIFT_RANGE[id] ? ln(...LIFT_RANGE[id], auraLevel(level)) * SUBTILE : 0;

/** The sources reaching each hero, hers and other units'. */
const sourcesOf = new WeakMap<Player, AuraSource[]>();
const sources = (player: Player): readonly AuraSource[] => sourcesOf.get(player) ?? [];

/**
 * Puts an aura on the field from `source` (the Desert Mercenary's, for one): it lifts the hero within its radius and
 * strikes round its centre from the next frame, until removeAuraSource. Its level and centre may change as it goes.
 */
export function addAuraSource(world: World, source: AuraSource) {
  const list = sourcesOf.get(world.player) ?? [];
  if (!list.includes(source)) sourcesOf.set(world.player, [...list, source]);
  field(world);
  lift(world.player);
}

/** Takes `source`'s aura off the field: what it lifted on her goes with the next frame's passives. */
export function removeAuraSource(world: World, source: AuraSource) {
  const list = sources(world.player);
  if (!list.includes(source)) return;
  sourcesOf.set(world.player, list.filter((s) => s !== source));
  fields.get(world)?.borne.get(source)?.forEach((slot) => slot.update(null, 0, 0, 0, false));
  lift(world.player);
}

/** The auras lifting her now, by the strongest source within reach of her (Player.auraLifts, for syncPassives). */
function lift(player: Player) {
  let lifted: Partial<Record<AuraId, number>> | undefined;
  const others: Partial<Record<AuraId, number>> = {};
  for (const s of sources(player)) {
    if (!isAura(s.id) || !lifts(s.id) || !(s.level > 0)) continue;
    if (s.centre !== player) {
      const r = liftRadius(s.id, s.level);
      if (s.id === 'redemption' || (s.centre.x - player.x) ** 2 + (s.centre.y - player.y) ** 2 > r * r) continue;
      others[s.id] = Math.max(others[s.id] ?? 0, s.level);
    }
    lifted ??= {};
    lifted[s.id] = Math.max(lifted[s.id] ?? 0, s.level);
  }
  player.auraLifts = lifted;
  aurasOf(player).others = others;
}

/**
 * The auras lifting one of her summons standing at `at` (HOR-3581): each source's, her gear's and her mercenary's and
 * his gear's, whose D2 radius of its centre reaches it, the strongest of each, as `lift` reads them for her. D2 1.14d's
 * party auras (skills.txt aurafilter 0x12003) reach every unit allied to their bearer, a summon counted as its owner,
 * so her summons in reach take them as she does. Meditation's reaches only players (0x12001), and Redemption redeems
 * round its bearer, so neither lifts a summon. His own passives' reach his converted by their options (Rally,
 * Benediction), as before.
 */
export function liftsAt(world: World, at: { x: number; y: number }): Partial<Record<AuraId, number>> {
  const lifted: Partial<Record<AuraId, number>> = {};
  for (const s of sources(world.player)) {
    if (!isAura(s.id) || !lifts(s.id) || !(s.level > 0) || s.id === 'meditation' || s.id === 'redemption') continue;
    const r = liftRadius(s.id, s.level);
    if ((s.centre.x - at.x) ** 2 + (s.centre.y - at.y) ** 2 > r * r) continue;
    lifted[s.id] = Math.max(lifted[s.id] ?? 0, s.level);
  }
  return lifted;
}
/** An aura on the hero, for the HUD's buff row (HOR-8235, heroBuffs.ts): whose it is and at what level. */
export interface HeroAura {
  id: AuraId;
  /** This game's level (of an aura's 5); `d2` an item's own D2 level, which its item box gives. */
  level: number;
  d2?: number;
  from: 'own' | 'gear' | 'mercenary';
}

/**
 * The auras on the hero now (HOR-8235), one each, as D2 never stacks an aura on itself: the strongest of her own
 * learned aura's, her gear's (all of them, striking or lifting: she bears them) and another unit's lifting her within its
 * reach (her mercenary's and his gear's, aurasOf.others, which `lift` reads every frame). Between equal levels her own
 * counts first, then her gear's. Read, never made: the HUD asks every frame.
 */
export function heroAuras(world: World): HeroAura[] {
  const player = world.player;
  const a = auras.get(player);
  const gear = worn.get(player);
  if (!a && !gear?.length) return [];
  const best = new Map<AuraId, HeroAura>();
  const offer = (aura: HeroAura) => {
    const had = best.get(aura.id);
    if (!had || aura.level > had.level) best.set(aura.id, aura);
  };
  if (a) for (const [id, level] of Object.entries(a.own) as [AuraId, number][]) if ((world.heldPassives?.[id] ?? 0) > 0 && level > 0) offer({ id, level, from: 'own' });
  for (const s of gear ?? []) if (isAura(s.id) && s.level > 0) offer({ id: s.id, level: s.level, ...(s.d2Level && { d2: s.d2Level }), from: 'gear' });
  // His gear's at its item's D2 level, as its item box words it (Insight's "Level 17 Meditation"), as her gear's: the
  // source in reach at the level `lift` kept. His hired aura has none, and goes at this game's, as his panel gives it.
  if (a)
    for (const [id, level] of Object.entries(a.others) as [AuraId, number][]) {
      if (!((level ?? 0) > 0)) continue;
      const d2 = sources(player).find((s) => s.centre !== player && s.id === id && s.level === level)?.d2Level;
      offer({ id, level, ...(d2 && { d2 }), from: 'mercenary' });
    }
  return [...best.values()];
}

// What they do on a summon (minions.ts), handed in as this loads (summonAuras.ts).
useSummonAuras({ at: liftsAt, defiance, prayer: prayerRegen, thorns: thornsShare, haste: fanaticism });

/**
 * Whether aura `id` at `level` (auraLevels) is his own, his passive's or his gear's, rather than another unit's lifting
 * him past it (HOR-2581): the mercenary's auras take no option of his (docs/design/2026-10-23-skill-modifiers.md).
 */
function ownsAura(player: Player, id: AuraId, level: number | undefined) {
  return !!level && level > 0 && (aurasOf(player).own[id] ?? 0) >= level;
}

/** The art a gear aura draws besides its overlays on the hero: what it hits with. */
const GEAR_AURA_HITS: Partial<Record<AuraId, string[]>> = {
  holyFire: ['hit_holyfire'],
  holyFreeze: ['ice_explode'],
  holyShock: ['lightning'],
  conviction: ['convictionback'],
  sanctuary: ['sanctuarybolt'],
  // Redemption's healing flash on whoever it heals (HOR-6329: a Sorceress's Phoenix healed her with nothing shown).
  redemption: ['healing'],
};

/** What an aura from elsewhere draws, for another class to load (classes/art.ts borrow). */
export function gearAuraArt(id: string): string[] {
  return isAura(id) ? [...AURA_ART[id].map((art) => art.name), ...(GEAR_AURA_HITS[id] ?? [])] : [];
}

/** Each hero's gear's sources, centred on her. */
const worn = new WeakMap<Player, AuraSource[]>();

/**
 * Gear's auras on the hero, at their levels: sources centred on her (addAuraSource), whatever the class, beside his own,
 * the higher level where both have one.
 */
export function wearAuras(world: World, levels: Partial<Record<string, number>>, d2: Partial<Record<string, number>> = {}) {
  const { player } = world;
  for (const s of worn.get(player) ?? []) removeAuraSource(world, s);
  const gear = gearSources(player, levels, d2);
  worn.set(player, gear);
  for (const s of gear) addAuraSource(world, s);
  keepAttackAdds(player, auraLevels(player));
}

/** Gear's auras at `levels` (their items' D2 levels `d2`) as sources centred on `player`. */
function gearSources(player: Player, levels: Partial<Record<string, number>>, d2: Partial<Record<string, number>> = {}) {
  const gear: AuraSource[] = [];
  for (const [id, level] of Object.entries(levels)) if (isAura(id) && level && level > 0) gear.push({ centre: player, id, level, d2Level: d2[id] });
  return gear;
}

/**
 * Gear's auras on a hero no run's frame is wearing them on (HOR-4454): the camp's, the one between runs, and the run's
 * while the character screen previews an item on her. Her numbers count them as a run's frame puts them (wearAuras):
 * those that lift her lift her (Player.auraLifts, for syncPassives) and the holy auras add to her attacks, with nothing
 * struck or drawn. Returns what puts the auras she wore before back on her.
 */
export function wearIdleAuras(player: Player, levels: Partial<Record<string, number>>, d2: Partial<Record<string, number>> = {}): () => void {
  const had = { worn: worn.get(player), sources: sourcesOf.get(player) };
  const gear = gearSources(player, levels, d2);
  worn.set(player, gear);
  sourcesOf.set(player, [...sources(player).filter((s) => !had.worn?.includes(s)), ...gear]);
  lift(player);
  keepAttackAdds(player, auraLevels(player));
  return () => {
    if (had.worn) worn.set(player, had.worn);
    else worn.delete(player);
    if (had.sources) sourcesOf.set(player, had.sources);
    else sourcesOf.delete(player);
    lift(player);
    keepAttackAdds(player, auraLevels(player));
  };
}

/**
 * Auras borne by a unit standing beside her that no run's frame bears now (HOR-8288): her hireling's, for the character
 * screen between runs, where none stands (merc.ts standingAuras). Each lifts her as a source in reach of her does in a
 * run (lift): none is hers, so none adds to her attacks nor strikes. Returns what takes them off again; her passives
 * follow the lifts at the caller's syncPassives, as in a run.
 */
export function liftBeside(player: Player, auras: readonly Pick<AuraSource, 'id' | 'level' | 'd2Level'>[]): () => void {
  const had = sourcesOf.get(player);
  // Beside her: within every aura's reach, and not her (lift counts a source centred on her as her own).
  const beside = { x: player.x, y: player.y };
  sourcesOf.set(player, [...sources(player), ...auras.map(({ id, level, d2Level }) => ({ centre: beside, id, level, d2Level }))]);
  lift(player);
  return () => {
    if (had) sourcesOf.set(player, had);
    else sourcesOf.delete(player);
    lift(player);
  };
}

/**
 * His aura levels with those of the sources centred on him (his gear's). His own already count gear's +skills (HOR-386:
 * +all skills, +Offensive or Defensive Auras and "+3 to Holy Fire (Paladin Only)", past its 5 as D2's go past 20, on an
 * aura he has learned, as D2's need a point in it), and the lifts (Player.auraLifts). An item's aura holds at its own
 * level unless his is higher.
 */
function auraLevels(player: Player): Auras['levels'] {
  const own = aurasOf(player).levels;
  let levels: Auras['levels'] | null = null;
  for (const s of sources(player)) {
    if (s.centre !== player || !isAura(s.id) || !(s.level > 0) || (own[s.id] ?? 0) >= s.level) continue;
    levels ??= { ...own };
    levels[s.id] = Math.max(levels[s.id] ?? 0, s.level);
  }
  return levels ?? own;
}

/**
 * The item's own D2 level of aura `id` where her gear's holds it at `level` over her own (auraLevels): the highest of her
 * worn sources at that level (gearSources). Undefined where her own holds it, or none carries its item's level.
 */
function gearAuraD2(player: Player, id: AuraId, level: number) {
  if (!(level > (aurasOf(player).levels[id] ?? 0))) return undefined;
  let d2: number | undefined;
  for (const s of sources(player)) if (s.centre === player && s.id === id && s.level === level && s.d2Level) d2 = Math.max(d2 ?? 0, s.d2Level);
  return d2;
}

/** One aura that strikes, round its centre: his own and his gear's round him, another source's round its bearer. */
interface Striker {
  centre: { x: number; y: number };
  level: number;
  caster: Caster;
  /**
   * Whose strike it is (World.source, HOR-2583): her own aura's id, her gear's (`gear <id>`) where its level is the
   * higher, a bearer's (her Desert Mercenary's, mercs/desert.ts) his, `merc.<id>`.
   */
  source: string;
  /** An item's: how far it strikes, D2's radius at the item's level (strikeRadius, HOR-5196). Unset, the Paladin's own. */
  reach?: number;
}

/** Each of aura `id`'s strikers now, the strongest first (`levels`: his, auraLevels). */
function strikers(world: World, id: AuraId, levels: Auras['levels']): Striker[] {
  const { player } = world;
  const found: Striker[] = [];
  const own = levels[id];
  const reach = (s: AuraSource | undefined) => (s?.d2Level ? strikeRadius(id, s.d2Level) || undefined : undefined);
  if (own) {
    const gear = own > (aurasOf(player).levels[id] ?? 0);
    const worn = gear ? sources(player).find((s) => s.id === id && s.centre === player && s.level === own) : undefined;
    found.push({ centre: player, level: own, caster: world, source: gear ? gearSource(id) : id, reach: reach(worn) });
  }
  for (const s of sources(player)) {
    if (s.id === id && s.centre !== player && s.level > 0) found.push({ centre: s.centre, level: s.level, caster: s.caster ?? world, source: `merc.${id}`, reach: reach(s) });
  }
  return found.length > 1 ? found.sort((a, b) => b.level - a.level) : found;
}

// ——— The upkeep: what runs every frame for the run ———

interface Dash {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  /** Set off along the player's steering, rather than standing (kit.ts steeredOff, HOR-372). */
  steered: boolean;
  time: number;
  duration: number;
  damage: number;
  hit: Set<Enemy>;
  trail: number;
  /** Charge's and Herald's Trail (HOR-2581): the burning ground it leaves, a tick's damage. */
  burn?: number;
  onEnd: (world: World, dash: Dash) => void;
  /**
   * The skill that charged (World.source), whose blows his upkeep deals as it (HOR-1039): Herald of Zakarum's are its
   * own weapon blows, with the weapon's added elements, whether or not he holds Charge.
   */
  source: string;
}

interface Field {
  dash: Dash | null;
  /**
   * Holy Shield: up until this world time, adding `block` to his shield's Chance to Block and `level`'s Defense,
   * smiting what he blocks for `smite`. `reduced` is the share of damage its Defense takes off now (damageTaken).
   * `exiled`: Exile holds it now, which keeps it for good (its evolution keeps it), so Holy Shield's options wait.
   */
  shieldUntil: number;
  exiled: boolean;
  block: number;
  level: number;
  smite: number;
  reduced: number;
  /** Seconds to Sanctuary's next repulse. */
  repel: number;
  /** Seconds to an item's Sanctuary's next pulse (D2_SANCTUARY_EVERY). */
  gearRepel: number;
  /** Seconds to each holy aura's next pulse; another unit's keep their own pace while his option changes his (`Rest`). */
  pulses: { fire: number; freeze: number; shock: number; fireRest: number; freezeRest: number; shockRest: number; chill: number };
  /** World time each monster's conviction overlay runs out. */
  marked: WeakMap<Enemy, number>;
  /** Monsters Conversion has turned, fighting for him. */
  converted: Convert[];
  /** World time each monster that turned back on him may be turned again. */
  unturned: WeakMap<Enemy, number>;
  /** World time Redemption's healing overlay may show on him again. */
  redeemed: number;
  overlays: RidingOverlay[];
  /** The overlays of each aura from elsewhere borne by another unit, drawn on it (drawAuras). */
  borne: Map<AuraSource, RidingOverlay[]>;
  /** Skill modifiers' own (HOR-2581): Passion's Fervor; Exile's and Holy Shield's Retribution; the auras' (auraMods). */
  fervor: { target: Enemy | null; stacks: number };
  exileBlast: number;
  nextRetribution: number;
  mods: AuraModState;
}

/** A converted monster: off the field (dead, its sprite hidden) while a minion of its look fights in its place. */
interface Convert {
  enemy: Enemy;
  minion: Minion;
  /** Its blow and pace as it turned, before Might's and Vigor's Rally (rally), which reach it as they change. */
  damage: number;
  speed: number;
  until: number;
  /** The act it was turned in: a new act's field has no place for it. */
  act: number;
}

/**
 * D2's conversion overlay over each converted monster, while it lasts: drawn only, so kept off her state the checksum
 * reads (HOR-8157). On it, the swirl hashed as a missile where this page had its art when the monster turned, and as
 * nothing where it hadn't (a replay, which loads it at another time), and an honest Paladin's run parted there.
 */
const swirls = new WeakMap<Convert, Missile>();

const fields = new WeakMap<World, Field>();
/** When Holy Shield runs out, -Infinity if never cast (HOR-6746: AUTO SWAP renews an item's). Read, never made. */
export const holyShieldEnds = (world: World): number => fields.get(world)?.shieldUntil ?? -Infinity;
/** Holy Shield on him now (HOR-8235, the HUD's buff row): until when (Infinity under Exile) and its level; null for none. Read, never made. */
export function holyShieldOn(world: World): { until: number; level: number } | null {
  const f = fields.get(world);
  return f && f.shieldUntil > world.time ? { until: f.shieldUntil, level: f.level } : null;
}
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('paladin', (world) => fields.get(world));

/** The run's Paladin state; starts the upkeep the first time any of his skills is cast. */
function field(world: World): Field {
  let f = fields.get(world);
  if (!f) {
    f = {
      dash: null,
      shieldUntil: -Infinity,
      exiled: false,
      block: 0,
      level: 0,
      smite: 0,
      reduced: 0,
      repel: 0,
      gearRepel: 0,
      pulses: { fire: 0, freeze: AURA_PULSE / 3, shock: (AURA_PULSE * 2) / 3, fireRest: 0, freezeRest: BORNE_PULSE / 3, shockRest: (BORNE_PULSE * 2) / 3, chill: 0 },
      marked: new WeakMap(),
      converted: [],
      unturned: new WeakMap(),
      redeemed: 0,
      overlays: [0, 1, 2, 3].map(() => new RidingOverlay(world)),
      borne: new Map(),
      fervor: { target: null, stacks: 0 },
      exileBlast: 0,
      nextRetribution: 0,
      mods: newAuraMods(),
    };
    fields.set(world, f);
    everyFrame(world, 'paladin', upkeep);
  }
  return f;
}

function upkeep(world: World, dt: number) {
  const f = field(world);
  const { player } = world;
  holyShield(world, f);
  world.source = f.dash?.source ?? 'charge';
  // Charge's dash and blow are a weapon blow (skills.txt SrcDam 128), physical (HOR-1029).
  if (f.dash) dealAs(world, 'physical', () => dashOn(world, f, f.dash!, dt));
  // What lifts her from her gear and the units near her, for the next frame's passives (syncPassives).
  lift(player);
  const levels = auraLevels(player);
  keepAttackAdds(player, levels);
  auraMods(world, f, levels, dt);
  pulseAuras(world, f, levels, dt);
  // The weakest first: a monster within two Convictions is left at the strongest's.
  for (const s of strikers(world, 'conviction', levels).reverse()) convict(world, f, s.centre, s.level, s.centre === player, s.reach);
  recover(world, levels, dt);
  world.source = 'sanctuary';
  // Sanctuary is skills.txt EType mag (HOR-1029).
  const sanctuaries = strikers(world, 'sanctuary', levels);
  if (sanctuaries.length) dealAs(world, 'magic', () => repel(world, f, sanctuaries, dt));
  drawAuras(world, f, levels, dt);
  shieldGleam(world, f, dt);
}

/**
 * Holy Shield, while it's up, as D2's: its Chance to Block adds to his shield's, for D2's one block roll (combat.ts
 * blockChance, held to 75% with the shield's), and its Defense, with Defiance's synergy, takes its share off what
 * reaches him. Each blow or missile his shield turns aside, the blessed shield smites whoever struck (onBlock).
 */
function holyShield(world: World, f: Field) {
  const { player } = world;
  const up = world.time <= f.shieldUntil;
  // Retribution (HOR-2581): a third less block, from the option on now.
  player.skillBlock = up ? f.block * (shieldOption(world, f) === 'retribution' ? RETRIBUTION_BLOCK : 1) : 0;
  player.onBlock = up ? smiteBack : undefined;
  const defense = up ? shieldDefense(f.level, auraLevels(player).defiance ?? 0) : 0;
  const reduced = defense / DEFENSE_PER_REDUCED / 100;
  if (reduced === f.reduced) return;
  // Its Defense: Damage Reduced's points, physical (combat.ts physicalTaken, HOR-747), and the +% Defense monsters'
  // attack rating rolls against (defense.ts, HOR-5089).
  player.damageReduced = (player.damageReduced ?? 0) + asReduced(100 * (reduced - f.reduced));
  player.defensePercent = (player.defensePercent ?? 0) + (reduced - f.reduced) * DEFENSE_PER_REDUCED * 100;
  f.reduced = reduced;
}

/** Holy Shield's option, which waits while Exile holds his shield (Exile's own apply then). */
const shieldOption = (world: World, f: Field) => (f.exiled ? undefined : option(world, 'holyShield'));

/**
 * The missile his shield is turning aside now, if it's a missile he blocked: blockHit runs as one meets him
 * (monsterMissiles.ts strikeWith) before it bursts, and only one with physical damage is blocked. A melee blow's block
 * all but never finds one: each missile that met him last frame has struck or burst.
 */
function blockedMissile(world: World): HostileMissile | null {
  const { player } = world;
  return (
    world.hostiles.find((m) => {
      const r = m.radius + player.radius;
      return !m.dead && m.damage > 0 && !m.magic && (player.x - m.x) ** 2 + (player.y - m.y) ** 2 <= r * r;
    }) ?? null
  );
}

/** Holy Shield's blessed shield smites whoever it blocked. */
function smiteBack(world: World) {
  const f = field(world);
  const { player } = world;
  // Ward (HOR-2581): a blocked missile flies back at its shooter instead of the smite; Retribution: a holy nova round
  // him, now and then; Exile's Retribution: its blast.
  const mod = shieldOption(world, f);
  const missile = mod === 'ward' ? blockedMissile(world) : null;
  const source = world.source;
  world.source = 'holyShield';
  const smite = smiteBackHit({ player, synergy: 1 }, f.smite);
  // Magic, as its smiteBackHit counts it, whatever was dealing when he blocked (HOR-1029).
  // f.smite carries its cast's synergy (HOR-1033).
  if (missile) ward(world, missile, smite);
  else {
    const [attacker] = nearestEnemies(world, 1, player.radius + 50);
    if (attacker) dealAs(world, 'magic', () => strike(world, attacker, smite, 30));
  }
  if ((mod === 'retribution' || (f.exiled && f.exileBlast > 0)) && world.time >= f.nextRetribution) {
    const exile = f.exileBlast > 0;
    f.nextRetribution = world.time + (exile ? EXILE_RETRIBUTION : SHIELD_RETRIBUTION);
    // Exile's blast is Exile's: its own source, so its modifier and the probe see it.
    if (exile) world.source = 'exile';
    dealAs(world, 'magic', () => damageArea(world, player.x, player.y, exile ? 150 : SHIELD_NOVA, exile ? f.exileBlast * EXILE_RETRIBUTION_SHARE : smite * SHIELD_NOVA_SHARE));
    spawnMissile(world, 'cast_undead', player.x, player.y, { follow: player });
  }
  world.source = source;
}

/** Holy Shield's Ward (HOR-2581): the missile it blocked flies back at whoever shot it, landing the smite as it arrives. */
function ward(world: World, missile: HostileMissile, smite: number) {
  const shooter = missile.shooter ?? missile.owner;
  if (!shooter || shooter.dead) return;
  const { x, y } = world.player;
  const dx = shooter.x - x;
  const dy = shooter.y - y;
  const time = Math.max(0.05, SimMath.hypot(dx, dy) / WARD_SPEED);
  const anim = world.art.missiles[missile.name];
  spawnMissile(world, missile.name, x, y, { vx: dx / time, vy: dy / time, duration: time, direction: anim ? missileDirection(dx, dy, anim.directions) : 0 });
  schedule(world, time, () => dealAs(world, 'magic', () => strike(world, shooter, smite, 30, { x, y })));
}

/** His holy auras' damage on his attacks (holyAttacks), set again only when it changes. */
function keepAttackAdds(player: Player, levels: Auras['levels']) {
  const added = holyAttacks(player, levels);
  const had = player.attackAdds;
  const same = Object.values(HOLY_ATTACK).every(({ element }) => (added?.[element] ?? 0) === (had?.[element] ?? 0));
  if (!same) attackAdds(player, added);
}

const PULSE_ELEMENT = { fire: 'fire', freeze: 'cold', shock: 'lightning' } as const;
/** Each holy aura's clock for another unit's (BORNE_PULSE). */
const REST = { fire: 'fireRest', freeze: 'freezeRest', shock: 'shockRest' } as const;
/** Seconds Holy Freeze's slow holds a monster past its last 0.2 s pulse in the aura, before its cold resistance. */
const HOLY_FREEZE_HOLD = 0.3;
/** The least it holds after cold resistance: past the next pulse, so a monster standing in the aura stays slowed. */
const HOLY_FREEZE_HOLD_LEAST = 0.25;

/**
 * Offensive auras: Holy Fire, Holy Freeze and Holy Shock strike everything around their centre, his own and his gear's
 * round him every AURA_PULSE (D2's 2 s), another unit's every BORNE_PULSE, each monster by the strongest of a pulse.
 */
function pulseAuras(world: World, f: Field, levels: Auras['levels'], dt: number) {
  const p = f.pulses;
  const { player } = world;
  const own = (s: Striker) => s.centre === player;
  const frost = option(world, 'holyFreeze');
  const freezes = strikers(world, 'holyFreeze', levels);
  if (freezes.length) {
    // Holy Freeze's slow holds while monsters stay in it: D2's is the aura's own stat, not a chill's length, so the
    // difficulty's cold divisor leaves it be (HOR-448). D2's aura passes a monster whose ColdEffect is 0 or more by
    // (chill.ts coldTakes, HOR-5422). As every other chill, a cold immune shrugs it off and cold
    // resistance shortens its hold (combat.ts coldLengthOn, HOR-3914), never below the next pulse, so the hold after
    // leaving the aura is all it cuts. His own under Glacier slows none (its nova holds them instead), and under Deep
    // Freeze reaches as far as its pulse, half (HOR-2581).
    p.chill -= dt;
    if (p.chill <= 0) {
      p.chill = 0.2;
      for (const s of freezes) {
        if (own(s) && frost === 'glacier') continue;
        const reach = (s.reach ?? holyFreezeRadius(s.level)) * (own(s) && frost === 'deepFreeze' ? pulseShape(frost).reach : 1);
        for (const e of enemiesWithin(world, s.centre.x, s.centre.y, reach)) {
          if (!isImmune(world, e, 'cold') && coldTakes(e)) e.chilledFor = Math.max(e.chilledFor, HOLY_FREEZE_HOLD_LEAST, HOLY_FREEZE_HOLD * coldLengthOn(world, e));
        }
      }
    }
  }
  // Each its skills.txt EType (Holy Fire fire, Holy Freeze cold, Holy Shock ltng), whatever started his upkeep (HOR-1029).
  // His own auras' modifiers (HOR-2581): a pulse's reach and share (aura's own, round him), and its pace. His own and
  // his gear's pulse on D2's clock, another unit's on its own second (`Rest`, BORNE_PULSE).
  const tick = (key: keyof typeof p, element: Element, all: Striker[], run: (s: Striker, struck: Set<Enemy>) => void, every: number, covered?: () => Set<Enemy>) => {
    if (!all.length) return;
    p[key] -= dt;
    if (p[key] > 0) return;
    p[key] += every;
    const struck = covered?.() ?? new Set<Enemy>();
    const source = world.source;
    dealAs(world, element, () =>
      all.forEach((s) => {
        world.source = s.source;
        run(s, struck);
      }),
    );
    world.source = source;
  };
  // A monster in his own (or his gear's) and another unit's alike takes his alone, on his clock: each by the strongest.
  const pulse = (key: 'fire' | 'freeze' | 'shock', all: Striker[], run: (s: Striker, struck: Set<Enemy>) => void, every: number, reach: (s: Striker) => number) => {
    const mine = all.filter(own);
    tick(key, PULSE_ELEMENT[key], mine, run, every);
    const covered = () => new Set(mine.flatMap((s) => enemiesWithin(world, s.centre.x, s.centre.y, reach(s))));
    tick(REST[key], PULSE_ELEMENT[key], all.filter((s) => !own(s)), run, BORNE_PULSE, mine.length ? covered : undefined);
  };
  const fire = option(world, 'holyFire');
  world.source = 'holyFire';
  const fireReach = (s: Striker) => (s.reach ?? holyFireRadius(s.level)) * (own(s) ? pulseShape(fire) : NO_SHAPE).reach;
  pulse(
    'fire',
    strikers(world, 'holyFire', levels),
    (s, struck) => {
      const m = own(s) ? pulseShape(fire) : NO_SHAPE;
      const hit = own(s) ? holyFireHit : borneHit.holyFire;
      auraStrike(world, s.centre, fireReach(s), hit(s.caster, s.level) * m.share, 'hit_holyfire', struck);
    },
    AURA_PULSE,
    fireReach,
  );
  world.source = 'holyFreeze';
  pulse(
    'freeze',
    freezes,
    (s, struck) => {
      const m = own(s) ? pulseShape(frost) : NO_SHAPE;
      if (own(s) && frost === 'glacier') for (const e of enemiesWithin(world, s.centre.x, s.centre.y, s.reach ?? holyFreezeRadius(s.level))) freeze(world, e, GLACIER_HOLD);
      // D2's aura passes a monster cold takes not (its ColdEffect 0 or more) by, its damage too (HOR-5422).
      const hit = own(s) ? holyFreezeHit : borneHit.holyFreeze;
      auraStrike(world, s.centre, (s.reach ?? holyFreezeRadius(s.level)) * m.reach, hit(s.caster, s.level) * m.share, 'ice_explode', struck, 1, coldTakes);
    },
    frost === 'glacier' ? GLACIER_EVERY : AURA_PULSE,
    (s) => (s.reach ?? holyFreezeRadius(s.level)) * (own(s) ? pulseShape(frost) : NO_SHAPE).reach,
  );
  // Holy Shock's hit is D2's ShockHitSm, the same art as the 'lightning' overlay every class loads.
  const shock = option(world, 'holyShock');
  world.source = 'holyShock';
  pulse(
    'shock',
    strikers(world, 'holyShock', levels),
    (s, struck) => {
      const m = own(s) ? pulseShape(shock) : NO_SHAPE;
      const damage = (own(s) ? holyShockHit : borneHit.holyShock)(s.caster, s.level) * m.share;
      if (own(s) && shock === 'arc') return arc(world, s.centre, damage, struck);
      auraStrike(world, s.centre, (s.reach ?? holyShockRadius(s.level)) * m.reach, damage, 'lightning', struck);
      if (own(s) && shock === 'thunderhead') for (const e of struck) e.attackCooldown = Math.max(e.attackCooldown, THUNDERHEAD_STUN);
    },
    shock === 'thunderhead' ? THUNDERHEAD_EVERY : AURA_PULSE,
    (s) => (s.reach ?? holyShockRadius(s.level)) * (own(s) ? pulseShape(shock) : NO_SHAPE).reach,
  );
}

/** A holy aura's pulse under its option: its reach and its share (each a multiple of its own). */
const NO_SHAPE = { reach: 1, share: 1 };
function pulseShape(mod: string | undefined) {
  switch (mod) {
    case 'pyre':
      return { reach: 1, share: PYRE_PULSE };
    case 'focused':
      return { reach: 0.5, share: FOCUSED_PULSE };
    case 'trail':
      return { reach: 0.5, share: 1 };
    case 'wider':
      return { reach: WIDER_REACH, share: WIDER_PULSE };
    case 'glacier':
      return { reach: 1, share: GLACIER };
    case 'deepFreeze':
      return { reach: 0.5, share: DEEP_FREEZE };
    case 'arc':
      return { reach: 1, share: ARC };
    case 'thunderhead':
      return { reach: 1, share: THUNDERHEAD };
  }
  return NO_SHAPE;
}

/** Holy Shock's Arc (HOR-2581): the pulse chains from him through the nearest, up to ARC_JUMPS, ARC_REACH apart. */
function arc(world: World, from: { x: number; y: number }, damage: number, struck: Set<Enemy>) {
  let at = from;
  for (let i = 0; i < ARC_JUMPS; i++) {
    const [next] = nearestEnemies(world, 1, ARC_REACH, at, struck);
    if (!next) return;
    struck.add(next);
    const { x, y } = at;
    flash(world, 0.15, 0, 0, (g) => g.moveTo(x, y).lineTo(next.x, next.y).stroke({ width: 2, color: 0xcfe0ff }));
    spawnMissile(world, 'lightning', next.x, next.y, { follow: next });
    damageEnemy(world, next, damage);
    at = next;
  }
}

/** One aura's strike round `at`, on what a stronger one of its kind hasn't struck this pulse (`struck`). */
function auraStrike(world: World, at: { x: number; y: number }, radius: number, damage: number, overlay: string, struck: Set<Enemy>, chill = 0, takes: (e: Enemy) => boolean = () => true) {
  const victims = enemiesWithin(world, at.x, at.y, radius).filter((e) => !struck.has(e) && takes(e));
  victims.slice(0, MAX_AURA_HITS).forEach((e, i) => spawnMissile(world, overlay, e.x, e.y, { follow: e, delay: i * 0.01 }));
  // Barrels and urns in the aura burn too (combat.ts damageArea's reach).
  world.grid.query(at.x, at.y, radius + MAX_RADIUS, (e) => {
    if (e.dead || struck.has(e) || !takes(e)) return;
    const r = radius + e.radius;
    if ((e.x - at.x) ** 2 + (e.y - at.y) ** 2 > r * r) return;
    struck.add(e);
    damageEnemy(world, e, damage, chill);
  });
}

/** Conviction: monsters in it resist fire, cold and lightning less (Enemy.lowered), and wear D2's conviction overlay. */
function convict(world: World, f: Field, at: { x: number; y: number }, level: number, own = false, reach?: number) {
  // His own Conviction's modifier (HOR-2581): Wider further, weaker; Brand the toughest alone, harder; Lingering kept
  // after leaving, weaker.
  const mod = own ? option(world, 'conviction') : undefined;
  const by = convictionResist(level) * (mod === 'wider' ? CONVICTION_WIDER : mod === 'brand' ? BRAND : mod === 'lingering' ? LINGERING : 1);
  const lowering = { by: { fire: by, cold: by, lightning: by }, until: world.time + (mod === 'lingering' ? LINGERING_HOLD : CONVICTION_HOLD) };
  // Hers, her gear's or her mercenary's: what a Terror tier's boss reads of the elites she can hurt (HOR-3409, combat.ts canHurt).
  noteLowering(world, 'aura', lowering.by);
  const radius = reach ?? convictionRadius(level);
  const around = enemiesWithin(world, at.x, at.y, radius * (mod === 'wider' ? CONVICTION_WIDER_REACH : mod === 'brand' ? BRAND_REACH : 1));
  const branded = mod === 'brand' ? toughestOf(around) : null;
  for (const e of branded ? [branded] : around) {
    (e.lowered ??= {}).aura = lowering;
    if ((f.marked.get(e) ?? -Infinity) < world.time) {
      const until = world.time + 2.2 + simRandom();
      f.marked.set(e, until);
      spawnMissile(world, 'convictionback', e.x, e.y, { follow: e, duration: until - world.time });
    }
  }
}

/** D2's aura period (skills.txt Cleansing perdelay 50 frames): how often an item's Cleansing cuts what's left. */
const CLEANSE_EVERY = 50 / 25;

/**
 * The share of what's left of the poison and of each curse on her that an item's Cleansing at D2 level `d2` keeps at
 * each of its periods: skills.txt aurastat1 item_poisonlengthresist, 100-dm34 (Param3 30 to Param4 90), which D2MOO
 * SkillPal.cpp SKILLS_AuraCallback_BasicAura sets on the poison's state and each curable curse's: 61% at level 1
 * (Cure's), 25% at 13 (Plague's least).
 */
export const cleansingKeeps = (d2: number) => (100 - diminishing(30, 90, d2)) / 100;

/** The D2 level of the strongest Cleansing her items wear (Cure's 1, Plague's 13-17), 0 for none. */
function itemCleansing(player: Player) {
  let d2 = 0;
  for (const s of sources(player)) if (s.centre === player && s.id === 'cleansing' && s.d2Level) d2 = Math.max(d2, s.d2Level);
  return d2;
}

/**
 * Cleansing, Resist Cold and Salvation: what monsters left on him wears off faster. An item's Cleansing is D2's at the
 * item's level (HOR-5261; HOR-8231: Cure's did nothing to a curse): every CLEANSE_EVERY what's left of the poison and of
 * Amplify Damage and Decrepify on her is cut to cleansingKeeps, as D2's. Its chill wears off faster still, as his own
 * Cleansing's does here (D2's touches no chill or freeze); his own wears the poison off faster beside it.
 */
function recover(world: World, levels: Auras['levels'], dt: number) {
  const a = world.afflictions;
  const item = itemCleansing(world.player);
  // Cleansing's Purge (HOR-2581) clears at once instead (auraMods); Shared keeps less of it for him.
  const cleanse = auraOption(world, 'cleansing', levels.cleansing);
  const share = cleanse === 'purge' ? 0 : cleanse === 'shared' ? SHARED : 1;
  const poison = (item ? (aurasOf(world.player).levels.cleansing ?? 0) : (levels.cleansing ?? 0)) * CLEANSING * share;
  const chill = (levels.cleansing ?? 0) * CLEANSING * share + (levels.resistCold ?? 0) * COLD_RECOVERY + (levels.salvation ?? 0) * SALVATION_RECOVERY;
  if (a.poison.left > 0) a.poison.left = Math.max(0, a.poison.left - dt * poison);
  if (a.chill > 0) a.chill = Math.max(0, a.chill - dt * chill);
  if (item && Math.floor(world.time / CLEANSE_EVERY) !== Math.floor((world.time - dt) / CLEANSE_EVERY)) {
    const keep = cleansingKeeps(item);
    a.poison.left *= keep;
    a.amplify *= keep;
    a.decrepify *= keep;
  }
}

/** Thorns (Player.onMeleeHit): whatever strikes him in melee takes its share of the blow back. */
function thorns(world: World, attacker: Enemy, damage: number) {
  const level = aurasOf(world.player).levels.thorns;
  if (!level || attacker.dead) return;
  // Thorns' own, not whatever the monster's blow came in under (HOR-2583).
  const source = world.source;
  world.source = 'thorns';
  // Bramble (HOR-2581): the nearest round the attacker too, the rest less; Duel: harder on elites and bosses.
  const mod = auraOption(world, 'thorns', level);
  const share = mod === 'bramble' ? BRAMBLE : mod === 'duel' ? (attacker.rank === 'normal' ? DUEL_REST : DUEL) : 1;
  const back = damage * thornsShare(level) * power(world, 'physical') * share;
  dealAs(world, 'physical', () => damageEnemy(world, attacker, back));
  if (mod === 'bramble') for (const e of besides(world, attacker, 3, BRAMBLE_REACH)) spill(world, e, back * BRAMBLE_SPLASH);
  bleed(world, attacker, world.player);
  world.source = source;
}

/**
 * The resist auras and Salvation from level `from` to `level`: what D2's gives at the one over the other, added to his
 * resistance to these elements, which D2 adds to gear's and caps (combat.ts resisted). Their maximum is resistAura's.
 */
function resist(
  player: Player,
  elements: Element[],
  level: number,
  from: number,
  of: (l: number) => number,
) {
  for (const element of elements) (player.resist ??= {})[element] = (player.resist[element] ?? 0) + of(level) - of(from);
}

/**
 * A resist aura at `level` (learned and +skills, or a lift's): its resistance at that level, its maximum at his hard
 * points (resistMax). Under a lift, the level isn't his own: refresh puts the maximum at his own on the same sync.
 */
function resistAura(player: Player, element: Element, id: AuraId, level: number, from: number) {
  resist(player, [element], raise(player, id, level), from, resistOf);
  resistMax(player, element, id, (player.auraLifts?.[id] ?? 0) >= level ? 0 : level);
}

/**
 * A resist aura's maximum at `own`, his own level in it (learned and +skills): +1% a hard point. A lift from elsewhere
 * (Player.auraLifts) has no hard points of his, and under a higher one his own still count (HOR-3919: it took them to 0).
 */
function resistMax(player: Player, element: Element, id: AuraId, own: number) {
  const a = aurasOf(player);
  const max = maxResistOf(hardLevel(player, id, own));
  if (max === (a.maxResist[id] ?? 0)) return;
  (player.maxResist ??= {})[element] = (player.maxResist[element] ?? 0) + max - (a.maxResist[id] ?? 0);
  if (max) a.maxResist[id] = max;
  else delete a.maxResist[id];
}

/** Redemption: the monsters slain near him this frame may each heal him, with D2's healing overlay. */
function redeem(world: World, f: Field) {
  const { player } = world;
  const level = aurasOf(player).levels.redemption;
  if (!level || player.life <= 0) return;
  // Ascension (HOR-2581): no healing, the souls gathered into a burst; Sacrament: only elites and bosses, always, more.
  const mod = option(world, 'redemption');
  const chance = mod === 'sacrament' ? 1 : REDEMPTION_CHANCE * level;
  for (const e of world.enemies) {
    // The slain, not those the monster bank let go or Conversion took off the field (dead with life left), nor one gear
    // laid to rest: D2's Redemption redeems corpses.
    if (!e.dead || e.life > 0 || e.rank === 'breakable' || e.restInPeace) continue;
    if (mod === 'sacrament' && e.rank === 'normal') continue;
    if ((e.x - player.x) ** 2 + (e.y - player.y) ** 2 > REDEMPTION_RADIUS ** 2 || simRandom() >= chance) continue;
    if (mod === 'ascension') {
      if (++f.mods.souls < ASCENSION_SOULS) continue;
      f.mods.souls = 0;
      const { x, y } = player;
      dealAs(world, 'magic', () => damageArea(world, x, y, ASCENSION_RADIUS, ASCENSION * level * power(world, 'magic')));
      spawnMissile(world, 'cast_undead', x, y);
      continue;
    }
    player.life = Math.min(player.maxLife, player.life + REDEMPTION_HEAL * (mod === 'sacrament' ? SACRAMENT : 1));
    if (world.time < f.redeemed) continue;
    f.redeemed = world.time + REDEMPTION_GLOW;
    spawnMissile(world, 'healing', player.x, player.y, { follow: player });
  }
}

/**
 * Sanctuary: the undead that step onto blessed ground are hurt and thrown back out, each by the strongest it's on. D2's
 * hits and repels the undead alone (HOR-2287); the living walk on it untouched, into his blows.
 */
function repel(world: World, f: Field, all: Striker[], dt: number) {
  f.repel -= dt;
  f.gearRepel -= dt;
  // An item's pulses on D2's clock, every 2 s (HOR-5884); the rest on SANCTUARY_EVERY's.
  const pulse = f.repel <= 0;
  const gearPulse = f.gearRepel <= 0;
  if (!pulse && !gearPulse) return;
  if (pulse) f.repel = SANCTUARY_EVERY;
  if (gearPulse) f.gearRepel = D2_SANCTUARY_EVERY;
  const struck = new Set<Enemy>();
  // His own Sanctuary's modifier (HOR-2581): Hallowed holds the undead in it, harder; Wider further, weaker; Consecrate
  // hurts every monster, weaker, throwing none.
  const mod = option(world, 'sanctuary');
  for (const { centre, level, caster, source, reach } of all) {
    const own = centre === world.player;
    // An item's (HOR-5884): D2's reach at the item's level, knocking each undead back D2's step (skills.txt Sanctuary
    // ResultFlags' knockback) rather than out past its edge, with none of his option.
    const m = own && !reach ? mod : undefined;
    // Another unit's is his (`merc.sanctuary`, HOR-3549), as its pulses are; hers stays Sanctuary's.
    world.source = own ? 'sanctuary' : source;
    const radius = reach ?? sanctuaryRadius(level) * (m === 'wider' ? SANCTUARY_WIDER_REACH : 1);
    // An item's pulse, D2's every 2 s, carries the four of ours a second its level deals, as D2's pulse does its whole:
    // Lawbringer's level 18 hit for 20 at our level 5, ×4, 80, where D2's pulse hits 78-96 (HOR-5884).
    const pace = reach ? D2_SANCTUARY_EVERY / SANCTUARY_EVERY : 1;
    const damage = sanctuaryHit(caster, level) * pace * (m === 'hallowed' ? HALLOWED : m === 'wider' ? SANCTUARY_WIDER : m === 'consecrate' ? CONSECRATE : 1);
    // One between pulses still holds the monsters it covers from a weaker one's (each takes the strongest's alone).
    const now = reach ? gearPulse : pulse;
    for (const e of enemiesWithin(world, centre.x, centre.y, radius)) {
      if (struck.has(e) || (!e.type.undead && m !== 'consecrate')) continue;
      struck.add(e);
      if (!now) continue;
      damageEnemy(world, e, damage);
      if (reach) knockBack(world, e, centre, knockDistance(centre, e));
      else if (m !== 'hallowed' && m !== 'consecrate') pushOut(world, e, centre, radius + e.radius);
      spawnMissile(world, 'sanctuarybolt', e.x, e.y - 20 - cosmeticRandom() * 20, { z: e.y + 1 });
    }
  }
  world.source = 'sanctuary';
}

/**
 * The strongest aura he has (Sanctuary above all), his own, his gear's or one lifting him, and faintly the next one,
 * with their D2 overlays; and each aura borne by another unit, on it.
 */
function drawAuras(world: World, f: Field, levels: Auras['levels'], dt: number) {
  const { player } = world;
  const a = aurasOf(player);
  const owned = (Object.keys(levels) as AuraId[]).sort((x, y) => levels[y]! - levels[x]! || a.raised.indexOf(y) - a.raised.indexOf(x));
  const shown: AuraId[] = levels.sanctuary ? ['sanctuary', ...owned.filter((id) => id !== 'sanctuary')] : owned;
  // A fallen Paladin's auras go out with him.
  const dead = player.life <= 0 && player.revives === 0;
  const layers: { name: string; behind: boolean; alpha: number }[] = dead
    ? []
    : shown.slice(0, 2).flatMap((id, i) => AURA_ART[id].map((art) => ({ ...art, alpha: i === 0 ? 1 : SECOND_AURA_ALPHA })));
  f.overlays.forEach((slot, i) => {
    const layer = layers[i];
    slot.update(layer?.name ?? null, player.x, player.y, dt, layer?.behind ?? false, layer?.alpha);
  });
  const borne = sources(player).filter((s) => s.centre !== player && isAura(s.id));
  for (const s of borne) {
    if (!isAura(s.id)) continue;
    // One unit bearing an aura twice (a Desert Mercenary's Holy Freeze and his gear's, HOR-3549) draws it once.
    if (borne.some((o) => o !== s && o.centre === s.centre && o.id === s.id && (o.level > s.level || (o.level === s.level && borne.indexOf(o) < borne.indexOf(s))))) {
      f.borne.get(s)?.forEach((slot) => slot.update(null, 0, 0, 0, false));
      continue;
    }
    let slots = f.borne.get(s);
    if (!slots) f.borne.set(s, (slots = AURA_ART[s.id].map(() => new RidingOverlay(world))));
    AURA_ART[s.id].forEach((art, i) => slots[i].update(art.name, s.centre.x, s.centre.y, dt, art.behind));
  }
  for (const s of f.borne.keys()) if (!sources(player).includes(s)) f.borne.delete(s);
}

/**
 * The gleam's clock, by world: drawn only, its timing the cosmetic generator's, so it's kept off the field the checksum
 * reads (sumState 'paladin'). There, the drawing's random parted every Paladin with Holy Shield up from his replay
 * (HOR-7457).
 */
const gleams = new WeakMap<World, number>();

/** While Holy Shield is up, D2's gleam catches on his shield now and then. */
function shieldGleam(world: World, f: Field, dt: number) {
  if (world.time > f.shieldUntil) return;
  const left = (gleams.get(world) ?? 0) - dt;
  gleams.set(world, left);
  if (left > 0) return;
  gleams.set(world, 0.3 + cosmeticRandom() * 0.3);
  const { player } = world;
  // His shield hangs on his left arm: to the left of where he faces, at chest height.
  const lx = player.facingY;
  const ly = -player.facingX;
  const x = player.x + lx * 12 + (cosmeticRandom() - 0.5) * 8;
  const y = player.y + ly * 6;
  spawnMissile(world, 'sanctuarybolt', x, y - 34 - cosmeticRandom() * 12, { z: player.y + (ly >= 0 ? 1 : -1) });
}

// ——— Melee helpers ———

/** Monsters within his reach, nearest first. */
function inReach(world: World, reach = REACH) {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  return enemiesWithin(world, player.x, player.y, player.radius + reach).sort((a, b) => d2(a) - d2(b));
}

/** A weapon blow: damage (a critical strike on Blessed Aim's chance), D2's blood spurt away from the hit, and a shove. */
function strike(world: World, e: Enemy, damage: number, knock = 0, from: { x: number; y: number } = world.player) {
  if (e.dead) return;
  // Blessed Aim's modifier (HOR-2581): its share of his crit chance against this monster, and what its crits do beside.
  const aim = aurasOf(world.player).levels.blessedAim;
  const mod = auraOption(world, 'blessedAim', aim);
  if (aim && mod) {
    const s = strikeStats(world.player);
    const base = blessedAim(aim);
    const share = mod === 'executioner' ? (e.rank === 'normal' ? 0 : base * EXECUTIONER) : base * (mod === 'sundering' ? SUNDERING_CHANCE : STUNNING_CHANCE);
    s.crit += share - base;
    critStrike(world, e, damage);
    s.crit -= share - base;
    if (mod !== 'executioner' && simRandom() < share) {
      if (mod === 'sundering') for (const o of besides(world, e, 3, SUNDERING_REACH)) spill(world, o, damage * SUNDERING);
      else e.attackCooldown = Math.max(e.attackCooldown, STUNNING);
    }
  } else critStrike(world, e, damage);
  bleed(world, e, from);
  if (knock) knockBack(world, e, from, knock);
}

/** D2's blood spurt on a monster (or him), away from what hit it. */
function bleed(world: World, at: { x: number; y: number }, from: { x: number; y: number }) {
  const anim = world.art.missiles.blood1;
  if (anim) spawnMissile(world, 'blood1', at.x, at.y, { direction: missileDirection(at.x - from.x, at.y - from.y, anim.directions) });
}

/** Sacrifice's price for a blow at `target`: a share of his life, never his last point of it. No shield blocks it. */
function sacrificeLife(world: World, target: Enemy, share = SACRIFICE_COST) {
  const { player } = world;
  const cost = Math.min(player.maxLife * share, player.life - 1);
  if (cost <= 0) return;
  if (PROBE) probeTaken(world, cost, 'self', 'sacrifice (self)');
  noteHit(world, cost, 'physical', true);
  player.life -= cost;
  bleed(world, player, target);
}

/** One part of a weapon blow, dealt as `element` and scaled by that element's attack power (Vengeance's three). */
function elementalHit(world: World, e: Enemy, element: Element, damage: number, chill = 0) {
  dealAs(world, element, () => damageEnemy(world, e, vengeancePart(world, damage, element), chill));
}

/** Smite and Fist of the Heavens go for the biggest threat: act boss, super unique, champion, then the rest. */
const toughness = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);

/** The toughest of `near` (sorted nearest first): the nearest of the toughest rank. */
function toughest(near: Enemy[]) {
  return near.reduce<Enemy | null>((best, e) => (!best || toughness(e) > toughness(best) ? e : best), null);
}

/** Act boss or super unique: the monsters his melee goes out of its way for, as a D2 Paladin walks up to them. */
const isBoss = (e: Enemy) => toughness(e) >= 2;

/**
 * Where Vengeance and Rusthandle swing, of `near` (inReach's, nearest first), up to `count` (HOR-5087): a boss in reach
 * first, then the monsters with the most others within its burst (VENGEANCE_SPLASH) around them, as a D2 Avenger swings
 * into the pack. The toughest in reach was the nearest of a horde, so most of its bursts fell on one or two.
 */
function packMarks(world: World, near: readonly Enemy[], count: number) {
  const marks: Enemy[] = near.filter(isBoss).slice(0, count);
  let left = near.filter((e) => !marks.includes(e));
  while (marks.length < count && left.length) {
    const next = thickest(world, left, world.player, VENGEANCE_SPLASH)!;
    marks.push(next);
    left = left.filter((e) => e !== next);
  }
  return marks;
}

/** The nearest boss within `reach` of him, if any. */
function bossWithin(world: World, reach: number, skip?: Set<Enemy>) {
  return nearestEnemies(world, Infinity, reach, world.player, skip).find(isBoss) ?? null;
}

/** Bosses barely budge; act bosses not at all. */
const steadiness = (e: Enemy) => (e.rank === 'actBoss' ? 0 : e.rank === 'boss' ? 0.3 : e.rank === 'breakable' ? 0 : 1);

function knockBack(world: World, e: Enemy, from: { x: number; y: number }, distance: number) {
  // Only as far as it can stand: a wall or a blocking prop stops it (combat.ts shove, HOR-2160).
  shove(world, e, from, distance * steadiness(e));
}

function pushOut(world: World, e: Enemy, from: { x: number; y: number }, to: number) {
  const d = SimMath.hypot(e.x - from.x, e.y - from.y);
  if (d < to) knockBack(world, e, from, to - d);
}

// ——— Charge ———

/**
 * Where a charge goes. Running, only along his run, never back into the horde he's leaving (HOR-136): when monsters
 * stand in the way, through them, and on to a boss in the way, the way a D2 Paladin opens on one; never past where a
 * click walks him nor past a chest or an item in his way, and not in heading()'s grace after a let-go, when the player
 * isn't steering him anywhere yet (HOR-372). Standing: at a boss in view, else at the thickest pack in reach (HOR-3411),
 * among the monsters at least CHARGE_MIN away (HOR-3180), else at the nearest.
 */
function chargeCourse(world: World, reach: number, skip?: Set<Enemy>) {
  const { player } = world;
  const dir = heading(player);
  if (dir) {
    if (!steering(player)) return null;
    const far = Math.min(Math.max(reach, BOSS_CHARGE_REACH), reachAhead(world, dir, Infinity));
    const ahead = inPath(world, dir, far, 30).filter((e) => !skip?.has(e));
    const along = (e: Enemy) => (e.x - player.x) * dir.x + (e.y - player.y) * dir.y;
    const boss = ahead.find(isBoss);
    const length = boss ? Math.min(far, along(boss) + 24) : ahead.some((e) => along(e) < reach) ? Math.min(far, reach) : 0;
    return length >= CHARGE_MIN ? { dx: dir.x, dy: dir.y, length } : null;
  }
  const boss = bossWithin(world, Math.max(reach, BOSS_CHARGE_REACH), skip);
  if (boss) return courseTo(player, boss, Math.max(reach, BOSS_CHARGE_REACH));
  // The nearest past CHARGE_MIN, else the nearest (HOR-3180): deep in a pack, the nearest touches him, and a charge at
  // it was a lunge of a few dozen px with no way home, its recharge spent (Charge started its recharge and the hero didn't move). Its blow then lands on one further out, and the dashes run through those between. Of those, the one with the
  // most monsters round it (HOR-3411): the nearest sent him at a stray one beside a pack of twenty ("1-2 seconds to
  // kill 1 mob instead of 20").
  const near = nearestEnemies(world, PACK_CANDIDATES, reach, player, skip);
  const target = thickest(world, near.filter((e) => SimMath.hypot(e.x - player.x, e.y - player.y) >= CHARGE_MIN)) ?? near[0];
  return target ? courseTo(player, target, reach) : null;
}

/** A dash at `target`, up to `reach` long, ending just past its middle so the blow lands. */
function courseTo(from: { x: number; y: number }, target: Enemy, reach: number) {
  const d = SimMath.hypot(target.x - from.x, target.y - from.y) || 1;
  return { dx: (target.x - from.x) / d, dy: (target.y - from.y) / d, length: Math.min(reach, d + 24) };
}

/** Starts a dash: he runs flat out along the course, cutting through what's in the way, then onEnd. */
function startDash(world: World, f: Field, course: { dx: number; dy: number; length: number }, damage: number, onEnd: Dash['onEnd'], level = 1) {
  const { player } = world;
  const duration = Math.max(0.12, course.length / CHARGE_SPEED);
  // Trail (HOR-2581): Charge's and Herald's path burns, at the skill's level (HOR-3482: Charge's burned at level 1's).
  const source = world.source ?? 'charge';
  const burn = (source === 'charge' || source === 'holyCharge') && option(world, source) === 'trail' ? (source === 'charge' ? chargeHit(world, level) * TRAIL_TICK : heraldBurst(world, level) * HERALD_TRAIL_TICK) : 0;
  f.dash = { x: player.x, y: player.y, ...course, steered: !!steering(player), time: 0, duration, damage, hit: new Set(), trail: 0, onEnd, source, ...(burn > 0 && { burn }) };
  // D2's Charge is a sprint into a swing: the run cycle, played fast.
  player.action = { mode: 'RN', time: 0, duration };
}

function dashOn(world: World, f: Field, dash: Dash, dt: number) {
  const { player } = world;
  dash.time += dt;
  // Steered off it, he stops where he is and swings (HOR-372).
  if (steeredOff(player, { x: dash.dx, y: dash.dy }, dash.steered)) {
    f.dash = null;
    dash.onEnd(world, dash);
    return;
  }
  const t = Math.min(1, dash.time / dash.duration);
  player.x = dash.x + dash.dx * dash.length * t;
  player.y = dash.y + dash.dy * dash.length * t;
  player.facingX = dash.dx;
  player.facingY = dash.dy;
  dash.trail -= dt;
  if (dash.trail <= 0) {
    dash.trail = 0.035;
    spawnMissile(world, 'charge', player.x, player.y, { z: player.y - 1 });
    // Trail (HOR-2581): his path burns, Charge's in fire, Herald's blessed ground in magic as its bursts are.
    if (dash.burn) dealAs(world, dash.source === 'holyCharge' ? 'magic' : 'fire', () =>
        // Charge's in D2's small fires; Herald's blessed ground in the holy bursts its own blows set off (cast_undead).
        dash.source === 'holyCharge' ? spawnZone(world, player.x, player.y, TRAIL_RADIUS, dash.burn!, TRAIL_TIME, 'cast_undead', { fit: 2, flat: true }) : spawnZone(world, player.x, player.y, TRAIL_RADIUS, dash.burn!, TRAIL_TIME, 'firesmall'),
    );
  }
  for (const e of enemiesWithin(world, player.x, player.y, player.radius + 14)) {
    if (dash.hit.has(e)) continue;
    dash.hit.add(e);
    if (dash.damage > 0) strike(world, e, dash.damage);
    // Thrown aside, off his path.
    const side = Math.sign((e.x - player.x) * dash.dy - (e.y - player.y) * dash.dx) || 1;
    knockBack(world, e, { x: e.x - dash.dy * side, y: e.y + dash.dx * side }, 26);
  }
  if (t < 1) return;
  f.dash = null;
  dash.onEnd(world, dash);
}

/** The blow a charge ends on: his attack swing at the toughest monster at the end of it. */
function chargeBlow(world: World, damage: number, stun = false, elite = 1) {
  const { player } = world;
  player.action = { mode: 'A1', time: 0, duration: 0.3 };
  const target = toughest(inReach(world, REACH + 10));
  if (!target) return;
  schedule(world, 0.12, () => {
    // Lance (HOR-2581): harder on an elite or a boss.
    strike(world, target, damage * (target.rank === 'normal' ? 1 : elite), 40);
    // Lance (HOR-2581): it stuns.
    if (stun) target.attackCooldown = Math.max(target.attackCooldown, STUN[target.rank]);
  });
}

// ——— Blessed Hammer's spiral ———

interface Spiral {
  angle: number;
  /** Speed along the spiral, and how fast it widens. */
  speed: number;
  growth: number;
  /** When (hammer age) it struck each boss it's still passing through. */
  struck: Map<Enemy, number>;
  /** A skill modifier's (HOR-2581): Tight Orbit's fixed ring and the turn it's on; Return's turn home; Hammerfall's burst. */
  orbit?: number;
  turn?: number;
  back?: number;
  burst?: number;
}
const spirals = new WeakMap<Projectile, Spiral>();

/**
 * Steers a hammer along an Archimedean spiral at a steady speed, so it whirls fast near him and sweeps wide later.
 * D2 winds it round the spot he cast from; here it winds round him, so the hammers keep guarding a hero on the run
 * (standing, as a Hammerdin does, it's the same spiral).
 */
function spiralFly(world: World, p: Projectile, dt: number) {
  const s = spirals.get(p);
  if (!s || dt <= 0) return;
  // A boss's big body takes the hammer again while it winds through.
  for (const e of p.hits) {
    if (!isBoss(e)) continue;
    const at = s.struck.get(e);
    if (at === undefined) s.struck.set(e, p.age);
    else if (p.age - at >= HAMMER_REHIT) {
      p.hits.delete(e);
      s.struck.delete(e);
    }
  }
  const { player } = world;
  // Return (HOR-2581): past its spiral it flies straight back through him, and may strike again.
  if (s.back !== undefined && p.age >= s.back) {
    if (s.turn !== -1) {
      s.turn = -1;
      p.hits.clear();
      const d = SimMath.hypot(player.x - p.x, player.y - p.y) || 1;
      p.vx = ((player.x - p.x) / d) * HAMMER_BACK_SPEED;
      p.vy = ((player.y - p.y) / d) * HAMMER_BACK_SPEED;
    }
    return;
  }
  // Tight Orbit: a fixed ring round him, struck again each turn.
  const r = s.orbit ?? SPIRAL_START + s.growth * p.age;
  const theta = s.orbit ? s.angle + (s.speed / s.orbit) * p.age : s.angle - (s.speed / s.growth) * SimMath.log(r / SPIRAL_START);
  if (s.orbit) {
    const turn = Math.floor((theta - s.angle) / (2 * Math.PI));
    if (turn !== s.turn) {
      s.turn = turn;
      p.hits.clear();
    }
  }
  p.vx = (player.x + SimMath.cos(theta) * r - p.x) / dt;
  p.vy = (player.y + SimMath.sin(theta) * r - p.y) / dt;
}

function hammerGone(world: World, p: Projectile) {
  const s = spirals.get(p);
  // Hammerfall (HOR-2581): it crashes where its spiral ends.
  if (s?.burst) {
    damageArea(world, p.x, p.y, HAMMERFALL_RADIUS, s.burst);
    spawnMissile(world, 'cast_undead', p.x, p.y);
  }
}

/** Blessed Hammer's and Zakarum's Hand's options (HOR-2581): how its hammers fly. */
function hammerShape(mod: string | undefined, damage: number, o: { life: number; speed: number; growth: number; orbit: number }) {
  if (mod === 'swarm') return { damage: damage * (o.orbit === ZAKARUM_ORBIT ? ZAKARUM_SWARM : SWARM), life: o.life, speed: o.speed, growth: o.growth };
  if (mod === 'tightOrbit') return { damage: damage * (o.orbit === ZAKARUM_ORBIT ? ZAKARUM_TIGHT : TIGHT_ORBIT), life: o.life, speed: o.speed * 2, growth: o.growth, orbit: o.orbit };
  if (mod === 'return') return { damage: damage * HAMMER_RETURN, life: o.life * 2, speed: o.speed, growth: o.growth, back: o.life };
  if (mod === 'hammerfall') return { damage, life: o.life, speed: o.speed, growth: o.growth, burst: damage * HAMMERFALL_BURST };
  return { damage, ...o, orbit: undefined };
}

function throwHammers(world: World, count: number, damage: number, o: { life: number; speed: number; growth: number; orbit?: number; back?: number; burst?: number }) {
  const { player } = world;
  const start = simRandom() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const angle = start + (i / count) * Math.PI * 2;
    const hammer = shoot(world, 'blessedHammer', player.x, player.y, angle, 0, {
      damage,
      life: o.life,
      radius: 12,
      pierce: 999,
      missile: 'blessedhammer',
      // D2's +50% of its magic against the undead and again against demons (missiles.txt blessedhammer's damage
      // function 5, dParam1 and dParam2 50), Zakarum's Hand's hammers too (HOR-2843).
      bane: HAMMER_BANE,
      onFly: spiralFly,
      onExpire: hammerGone,
    });
    // Drawn once, additive as missiles.txt has it, and lit by its own Light 5 (lighting.ts): a second added pass of its
    // frame, a stand-in for that light from before the lights, doubled both, and two dozen whirling round a Hammerdin
    // in a pack burned a white blot over him (HOR-3608).
    spirals.set(hammer, { angle, speed: o.speed, growth: o.growth, struck: new Map(), ...(o.orbit && { orbit: o.orbit }), ...(o.back && { back: o.back }), ...(o.burst && { burst: o.burst }) });
  }
}

// ——— Holy Bolt ———

/** Holy Bolt's damage: it does its own hits (double on the undead), so the projectile itself carries none. */
const boltDamage = new WeakMap<Projectile, number>();
/** An item's proc's or charge's holy bolts (Holy Bolt's and Fist of the Heavens'), D2's: the undead alone (holyBoltFly). */
const undeadOnly = new WeakSet<Projectile>();
const BOLT_RADIUS = 8;

function holyBoltFly(world: World, p: Projectile) {
  const damage = boltDamage.get(p) ?? 0;
  // An item's proc's or charge's (HOR-5884) is D2's (missiles.txt holybolt and fistoftheheavensbolt, sHitPar2 1): it
  // hurts the undead alone, its own damage, and flies on through the living. A "+N" line's is his own.
  const holy = undeadOnly.has(p);
  // Its own radius: Lance's is 1.5 times the plain bolt's (HOR-3496).
  for (const e of enemiesWithin(world, p.x, p.y, p.radius)) {
    if (p.hits.has(e) || (holy && !e.type.undead)) continue;
    p.hits.add(e);
    // D2's bane of the undead: monstats' undead (MonsterType.undead), HOR-1032. It read Enemy.kind for the fallback
    // kinds 'zombie' and 'skeleton', which no extracted monster is.
    damageEnemy(world, e, e.type.undead && !holy ? damage * 2 : damage);
    // missiles.txt CltHitSubMissile1: the starburst it hits with. (Its ProgOverlay, 'healing', is for the allies it heals.)
    spawnMissile(world, 'teethexplode', p.x, p.y);
    play('holyBolt.hit');
    // Lance (HOR-2581): it bursts on what it strikes.
    if (bursting.has(p)) damageArea(world, p.x, p.y, BOLT_LANCE_RADIUS, damage * BOLT_LANCE_BURST);
    if (p.pierce-- <= 0) {
      p.life = 0;
      return;
    }
    // Ricochet: on to the nearest it hasn't struck, as it would pierce.
    if (bouncing.has(p)) {
      const [next] = nearestEnemies(world, 1, BOLT_BOUNCE, e, p.hits);
      if (next) {
        const speed = SimMath.hypot(p.vx, p.vy);
        const a = SimMath.atan2(next.y - p.y, next.x - p.x);
        p.vx = SimMath.cos(a) * speed;
        p.vy = SimMath.sin(a) * speed;
      }
    }
  }
}

/** Holy Bolt's Lance and Ricochet (HOR-2581). */
const bursting = new WeakSet<Projectile>();
const bouncing = new WeakSet<Projectile>();

function holyBolt(world: World, angle: number, damage: number, pierce: number, speed = 340, burst = false, bounce = false) {
  const { player } = world;
  const bolt = shoot(world, 'holyBolt', player.x, player.y, angle, speed, { damage: 0, life: (1.3 * 340) / speed, radius: burst ? BOLT_RADIUS * 1.5 : BOLT_RADIUS, pierce, missile: 'holybolt', onFly: holyBoltFly });
  boltDamage.set(bolt, damage);
  if (castingFromCharge(world)) undeadOnly.add(bolt);
  if (burst) bursting.add(bolt);
  if (bounce) bouncing.add(bolt);
}

// ——— Vengeance ———

/**
 * Vengeance's blow: fire, cold and lightning burst on the monster struck, and half of each on those beside it, each
 * part its `shares` of its own synergies (vengeanceShares) as it was cast.
 */
function avenge(world: World, target: Enemy, damage: number, [fire, cold, lightning]: number[], weapon: number, mod?: string, attuned = ATTUNED) {
  if (target.dead) return;
  const { x, y } = target;
  const burst = (e: Enemy, amount: number) => {
    // Attuned (HOR-2581): the whole blow the element its mark resists least, weaker.
    if (mod === 'attuned') {
      const element = VENGEANCE_ELEMENTS.reduce((best, el) => (damageShare(world, e, el) > damageShare(world, e, best) ? el : best), VENGEANCE_ELEMENTS[0]);
      elementalHit(world, e, element, amount * (fire + cold + lightning) * attuned, element === 'cold' ? VENGEANCE_CHILL : 0);
      return;
    }
    elementalHit(world, e, 'fire', amount * fire);
    elementalHit(world, e, 'cold', amount * cold, VENGEANCE_CHILL);
    elementalHit(world, e, 'lightning', amount * lightning);
  };
  // Burst: a wider splash, weaker; Focused: the mark harder, the splash weaker; Cascade (Rusthandle's): on to the 2
  // nearest beyond the splash too.
  const splash = mod === 'burst' ? BURST_REACH : VENGEANCE_SPLASH;
  const share = mod === 'burst' ? BURST : 0.5;
  const beside = enemiesWithin(world, x, y, splash).filter((e) => e !== target);
  // The monster struck takes the weapon's blow (vengeanceWeapon), a physical one through strike(): a critical strike,
  // Life Stolen, gear's Crushing Blow, Open Wounds and procs on striking (HOR-4074). The bursts beside it are no blow.
  dealAs(world, 'physical', () => strike(world, target, weapon * (mod === 'focused' ? FOCUSED : 1)));
  if (!target.dead) burst(target, damage * (mod === 'focused' ? FOCUSED : 1));
  for (const e of beside) burst(e, damage * share * (mod === 'focused' ? FOCUSED_SPLASH : 1));
  // Cascade: on to the nearest further off.
  if (mod === 'cascade') for (const e of nearestEnemies(world, 2, CASCADE_REACH, target, new Set([target, ...beside]))) burst(e, damage * CASCADE);
  // D2 draws Vengeance as the three elements' hits on what it strikes.
  spawnMissile(world, 'hit_holyfire', x, y, { follow: target });
  spawnMissile(world, 'ice_explode', x, y);
  if (!spawnMissile(world, 'lightning', x, y, { follow: target, delay: 0.05 })) {
    flash(world, 0.25, x, y - 20, (g) => {
      g.circle(0, 0, 16).fill({ color: 0xff7a2a, alpha: 0.7 });
      g.circle(0, 0, 11).fill({ color: 0x8fd0ff, alpha: 0.7 });
      g.circle(0, 0, 6).fill({ color: 0xfff6a0 });
    });
  }
}

// ——— Conversion ———

/** Who Conversion can turn: ordinary monsters that walk and fight, of a look the act still has loaded. */
function convertible(world: World, f: Field, e: Enemy, champions = false) {
  return (
    (e.rank === 'normal' || (champions && e.rank === 'champion')) &&
    !UNTURNABLE.has(e.type.behaviour) &&
    (f.unturned.get(e) ?? 0) <= world.time &&
    e.life > 0 &&
    e.speed > 0 &&
    !e.summoned &&
    !e.heading &&
    !e.retiring &&
    e.mode !== 'rise' &&
    kept(world, e.look)
  );
}

/** Turns the strongest ordinary monster near him: it leaves the field and fights for him as a minion for a while. */
function convert(world: World, f: Field, l: number) {
  const { player } = world;
  const mod = option(world, 'conversion');
  // Fealty (HOR-3516): a champion too, one at a time beside the others. It took one monster of any rank at a time, the
  // cap's 2-3 down to 1, and its runs reached tier 7 against Legion's 15.
  const champion = mod === 'fealty' && !f.converted.some((c) => c.enemy.rank === 'champion');
  const near = enemiesWithin(world, player.x, player.y, CONVERT_RANGE).filter((e) => convertible(world, f, e, champion));
  const e = near.reduce<Enemy | null>((best, o) => (!best || o.life > best.life ? o : best), null);
  if (!e) return false;
  const until = world.time + conversionTime(l) * (mod === 'legion' ? 0.5 : 1);
  e.dead = true;
  e.sprite.visible = false;
  // Its art is the act's (MonsterBank): keep that look loaded while it fights for him, a few seconds at a time
  // (keepConverted), so a converted let go early doesn't keep it for its whole time (HOR-3435).
  world.monsters.hold(e.look, world.time + CONVERT_HOLD);
  const shot = e.type.melee.length ? null : (e.type.ranged.find((a) => a.missile)?.missile ?? null);
  // Might's and Vigor's Rally (HOR-2581) lift and hasten his converted too, from the frame's options on (auraMods).
  // Its own blow at most at TURNED_CEILING_TIER's (HOR-8672, summonBodies.ts turnedShare), his skill's part as ever.
  const held = turnedShare(world);
  const damage = (e.damage * 2 * held.blow + conversionDamage(l)) * power(world, 'magic');
  const speed = Math.max(e.speed, 120);
  const rallied = rally(world, auraLevels(player));
  const def: MinionDef = {
    group: 'conversion',
    // What it does is fixed as it turns (Legion's time, Fealty's champion); none is re-raised (retireStale): a
    // converted monster fights its time out.
    mod: mod ?? null,
    // By its kind's look where it came before its own art (HOR-7987), not by whether this machine's bank has it.
    anims: monsterLook(e.look ?? e.dressAs ?? e.type.look, e.anims),
    velocity: e.type.velocity,
    life: e.maxLife * CONVERT_LIFE * held.life,
    // Its life is the run's monster's, the tier's in it (MinionDef.ownLife), at most TURNED_CEILING_TIER's in blows.
    ownLife: true,
    damage: damage * rallied.damage,
    speed: speed * rallied.speed,
    radius: e.radius,
    attackRate: 1,
    reach: shot ? CONVERT_SHOT : 8,
    strike: shot ? (w, m, t) => convertedShot(w, m, t, shot) : undefined,
    tint: CONVERT_TINT,
    sound: e.type.sound ? `mon.${e.type.sound}` : e.type.art,
  };
  const m = spawnMinion(world, def, e.x, e.y);
  m.life = e.life * CONVERT_LIFE * held.life;
  // It's already standing: no rising (a monster's S1 is one of its skills).
  m.mode = 'NU';
  m.modeTime = 0;
  m.facingX = player.x - e.x;
  m.facingY = player.y - e.y;
  // states.txt conversion's overlay, conversionaura: D2's swirl over the converted while it lasts.
  const shown = spawnMissile(world, 'conversionaura', e.x, e.y, { follow: m, duration: until - world.time });
  if (!shown) flash(world, 0.5, e.x, e.y, (g) => g.circle(0, 0, e.radius + 10).stroke({ width: 3, color: CONVERT_TINT, alpha: 0.9 }));
  const swirl = shown ? (world.missiles.find((s) => s.follow === m) ?? null) : null;
  const turned: Convert = { enemy: e, minion: m, damage, speed, until, act: world.act };
  if (swirl) swirls.set(turned, swirl);
  f.converted.push(turned);
  // Beacon (the class balance of 26 Nov, in Redeemed's place): the converted draws the monsters around it in while it
  // fights for him, as a Lure (lure.ts) at Conversion's level, for as long as Grim Ward's law holds one or its time does.
  // One at a time, as every skill's own Lure stands (lure.ts `one`, HOR-8669): each of his three converted drew its own,
  // three Lures pulling one pile, and his deepest dealt 35B a second on a full field at T2400, four times every other
  // class's deepest with their Lures.
  if (mod === 'beacon') lureAt(world, () => (f.converted.includes(turned) ? m : null), lureReach(l), Math.min(until - world.time, lureTime(l)), undefined, 'conversion');
  return true;
}

/** A converted archer's or caster's shot: its own missile flies to the monster, which takes the hit as it lands. */
function convertedShot(world: World, m: Minion, target: Enemy, missile: string) {
  const dx = target.x - m.x;
  const dy = target.y - m.y;
  const time = Math.max(0.05, SimMath.hypot(dx, dy) / CONVERT_SHOT_SPEED);
  const anim = world.art.missiles[missile];
  const direction = anim ? missileDirection(dx, dy, anim.directions) : 0;
  spawnMissile(world, missile, m.x, m.y, { vx: dx / time, vy: dy / time, duration: time, direction });
  const damage = m.damage;
  schedule(world, time, () => damageEnemy(world, target, damage));
}

/**
 * Runs the converted out, before the minions move (update): one whose time is up turns on him again where it stands,
 * with its share of the life it has left; one that fell dies as itself, so he gets its experience.
 */
function keepConverted(world: World, f: Field) {
  if (!f.converted.length) return;
  f.converted = f.converted.filter((c) => {
    const fell = c.minion.life <= 0;
    const over = fell || world.time >= c.until || world.act !== c.act || givesWay(world, c.enemy);
    if (over) release(world, f, c, fell);
    else world.monsters.hold(c.enemy.look, world.time + CONVERT_HOLD);
    return !over;
  });
}

/**
 * Whether a converted monster goes now, its time not up: the bank waits for room for what the act must have (on a phone
 * the act boss's art, monsterBank.ts fitPhone) and the act no longer asks for its look, so it gives way as the field's
 * monsters of that look do. Held, the boss came only as the converted's time ran out (HOR-3435).
 */
const givesWay = (world: World, e: Enemy) => world.monsters.waiting && !kept(world, e.look);

/** Puts a converted monster back on the field in its minion's place (or lets it go), dying at once if it fell. */
function release(world: World, f: Field, c: Convert, fell: boolean) {
  const { enemy: e, minion: m } = c;
  // The minion goes without a death of its own, and its body with it: the monster takes its place again.
  dismissMinion(world, m);
  const swirl = swirls.get(c);
  if (swirl) swirl.duration = 0;
  // One from an act gone by, or whose area is behind him, is let go, as the monster bank lets stragglers go.
  if (world.act !== c.act || (!fell && !kept(world, e.look))) {
    e.sprite.destroy();
    return;
  }
  e.dead = false;
  e.x = m.x;
  e.y = m.y;
  e.life = Math.min(e.maxLife, Math.max(1, m.life / CONVERT_LIFE));
  e.mode = 'walk';
  e.anim = null;
  e.attack = null;
  e.skill = null;
  e.attackCooldown = Math.max(e.attackCooldown, 1);
  e.sprite.visible = true;
  e.sprite.position.set(e.x, e.y);
  e.sprite.zIndex = e.y;
  world.enemies.push(e);
  if (fell) damageEnemy(world, e, Infinity);
  else f.unturned.set(e, world.time + CONVERT_REST);
}

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what his options' own code reads ———

/** The option the hero has on for `skill` (an aura's too: they're passives), if any. */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: World, skill: string) => castOption(world, skill);
/** His option on aura `id` at `level`, while that's his own aura and not another unit's lifting him (ownsAura). */
const auraOption = (world: World, id: AuraId, level: number | undefined) => (ownsAura(world.player, id, level) ? option(world, id) : undefined);

/** Blessed Hammer's and Zakarum's Hand's. */
const SWARM = 0.72;
const SWARM_MORE = 2;
const TIGHT_ORBIT = 0.35;
const ZAKARUM_TIGHT = 0.35;
const ZAKARUM_SWARM = 0.7;
const HAMMER_ORBIT = 60;
const ZAKARUM_ORBIT = 70;
const HAMMER_RETURN = 0.62;
const HAMMER_BACK_SPEED = 360;
const HAMMERFALL_RADIUS = 60;
const HAMMERFALL_BURST = 0.8;
/** Holy Bolt's Fan, Lance and Ricochet. */
const BOLT_FAN = 5;
const BOLT_FAN_SPREAD = 0.7;
const BOLT_FAN_SHARE = 0.67;
const BOLT_LANCE = 0.95;
const BOLT_LANCE_SPEED = 220;
const BOLT_LANCE_RADIUS = 40;
const BOLT_LANCE_BURST = 0.3;
const BOLT_RICOCHET = 1;
const BOLT_BOUNCE = 120;
/** Zeal's Cleave and Focus. */
const ZEAL_CLEAVE_BLOW = 0.8;
const ZEAL_CLEAVE = 0.4;
const ZEAL_FOCUS = 1.15;
const ZEAL_EDGE = 1.1;
/** Charge's Arrival, Lance and Trail; Herald's Crusade, Lance and Trail. */
const ARRIVAL_RADIUS = 90;
const ARRIVAL = 0.15;
const CHARGE_LANCE = 1.6;
const CHARGE_TRAIL = 0.85;
const TRAIL_RADIUS = 20;
const TRAIL_TIME = 2.5;
const TRAIL_TICK = 0.15;
/** Herald's Trail gives up the stop bursts for its ground: at Charge's 0.15 it was 1.00 times none (HOR-3516). */
const HERALD_TRAIL_TICK = 0.3;
const CRUSADE_CHARGES = 5;
const CRUSADE = 1;
const CRUSADE_BLOWS = 0.75;
const HERALD_LANCE = 1.6;
/** Holy Shield's and Exile's Retribution, and Holy Shield's Ward. */
const SHIELD_RETRIBUTION = 1;
const RETRIBUTION_BLOCK = 2 / 3;
const WARD_SPEED = 600;
const SHIELD_NOVA = 90;
/**
 * Holy Shield's Retribution nova: this share of the smite to each it reaches, and Exile's Retribution blast this share of
 * its own. Whole, each did 10 and 2.2 times their skill's plain damage in a Terror pack (HOR-2581, tried in the game).
 */
const SHIELD_NOVA_SHARE = 0.07;
const EXILE_RETRIBUTION_SHARE = 0.45;
const EXILE_RETRIBUTION = 0.8;
/** Smite's Rebound and Pin. */
const REBOUND_BASH = 0.85;
const REBOUND = 0.3;
const REBOUND_MOST = 3;
const REBOUND_REACH = 50;
const PIN = 0.05;
const PIN_TIME = 2;
const SMITE_EDGE = 1.1;
/** Sacrifice's and Bloodrise's Bloodletting, Martyr, Atonement, Whirl and Hemorrhage. */
const BLOODLETTING_BLOW = 0.8;
const BLOODLETTING = 0.15;
const BLOODLETTING_MOST = 3;
const BLOODLETTING_REACH = 50;
const MARTYR_COST = 0.03;
const MARTYR_HOLD = 0.2;
const MARTYR = 0.8;
const ATONEMENT = 0.95;
const WHIRL = 0.12;
/** Hemorrhage's wounds: no critical strike, and some outlive their monster; at 45% they were 0.99 times none (HOR-3516). */
const HEMORRHAGE = 0.6;
const WOUND_TICKS = 3;
/** Vengeance's and Rusthandle's Burst, Focused, Attuned, Cascade and Duel. */
const BURST_REACH = 90;
const BURST = 0.2;
const FOCUSED = 1.25;
const FOCUSED_SPLASH = 0.7;
const CASCADE = 1;
const ATTUNED = 0.85;
/** Rusthandle's Attuned: Conviction beside it leaves little to choose between, so 0.85 was 0.95-0.97 times none (HOR-3516). */
const RUST_ATTUNED = 0.95;
const CASCADE_REACH = 120;
const RUST_DUEL = 0.6;
/** Fist of the Heavens' Storm, Judgement and Twin Strike. */
const STORM_TARGETS = 4;
const STORM = 0.7;
const STORM_BOLTS = 6;
const JUDGEMENT = 2.3;
const TWIN_STRIKE = 0.6;
const TWIN_STRIKE_GAP = 0.35;
/** Passion's Sweep and Fervor. */
const PASSION_SWEEP_BLOW = 0.8;
const PASSION_SWEEP = 0.18;
const FERVOR = 0.025;
/**
 * Passion's and Alma Negra's Holy Edge: half the blow as lightning, which Conviction lowers too. 0.92 measured 1.27-1.30
 * times none on the ladder with the weapon's elements kept (HOR-3481), 13-20% above Fervor and Wide Wave; 0.78 is
 * 1.08-1.12 with Conviction and 0.95-0.97 without (HOR-3516).
 */
const EDGE = 0.78;
const FERVOR_MOST = 10;
/** Exile's Echo and Focused. */
const EXILE_ECHO = 0.52;
const EXILE_ECHO_AGAIN = 1;
const EXILE_FOCUSED = 80;
const EXILE_FOCUSED_SHARE = 0.6;
/** Alma Negra's Wide Wave and Fault Line. */
const WIDE_WAVE_RADIUS = 130;
const WIDE_WAVE = 0.19;
const FAULT_LENGTH = 200;
/** Fault Line's share: its line reaches fewer than the ring, and at 35% it was 0.91-0.93 times none (HOR-3516). */
const FAULT = 0.5;

/** Damage of his on `e` that isn't a weapon blow: no crit, Crushing Blow or procs (what an option spills onto others). */
const spill = (world: World, e: Enemy, damage: number) => dealAs(world, 'physical', () => damageEnemy(world, e, damage));

/** Up to `most` monsters within `reach` of `e`, nearest first, never `e`. */
const besides = (world: World, e: Enemy, most: number, reach: number) => nearestEnemies(world, most, reach, e, new Set([e]));

/** Sacrifice's and Bloodrise's hold (Martyr's lower), before a blow. */
const held = (world: World, mod: string | undefined) =>
  mod === 'martyr' ? world.player.life < world.player.maxLife * MARTYR_HOLD : holdsSacrifice(world.player.life, world.player.maxLife);

/** Sacrifice's and Bloodrise's blow under their option: Martyr's harder the lower he is. */
function sacrificeShare(world: World, mod: string | undefined) {
  const { player } = world;
  if (mod === 'martyr') return 1 + MARTYR * Math.max(0, 1 - player.life / player.maxLife);
  return mod === 'bloodletting' ? BLOODLETTING_BLOW : mod === 'atonement' ? ATONEMENT : 1;
}

/** Bloodrise's Hemorrhage: wounds that bleed `damage` over WOUND_TICKS seconds, plain physical damage. */
function wound(world: World, e: Enemy, damage: number) {
  for (let i = 1; i <= WOUND_TICKS; i++) schedule(world, i, () => !e.dead && spill(world, e, damage / WOUND_TICKS));
}

/** The holy auras' options. */
const PYRE_PULSE = 0.7;
const PYRE_MOST = 3;
const PYRE_REACH = 60;
const FOCUSED_PULSE = 1.7;
const WIDER_REACH = 1.7;
const WIDER_PULSE = 0.6;
// Glacier and Thunderhead strike every 3 s for the damage of 1.5 pulses, as much a second as D2's 2 s pulse (HOR-8039:
// 3 of the 1 s pulse's before).
const GLACIER = 1.5;
const GLACIER_EVERY = 3;
const GLACIER_HOLD = 0.6;
const DEEP_FREEZE = 1.6;
const ARC = 1.5;
const ARC_JUMPS = 8;
const ARC_REACH = 150;
const THUNDERHEAD = 1.5;
const THUNDERHEAD_EVERY = 3;
const THUNDERHEAD_STUN = 0.3;
const FIRE_TRAIL_EVERY = 0.3;
const FIRE_TRAIL_TIME = 2;
/** Conviction's. */
const CONVICTION_WIDER = 0.6;
const CONVICTION_WIDER_REACH = 1.8;
const BRAND = 1.5;
/** Brand's reach for the toughest, a share of Conviction's: 400 of its old 210 (HOR-5220). */
const BRAND_REACH = 1.9;
/** Lingering's cut: monsters come toward him, so the hold rarely counts; at 0.75 it was 0.87-0.92 times none (HOR-3516). */
const LINGERING = 0.9;
const LINGERING_HOLD = 3;
/** Thorns', Blessed Aim's, Sanctuary's and Redemption's. */
const BRAMBLE = 0.8;
const BRAMBLE_SPLASH = 0.5;
const BRAMBLE_REACH = 60;
const SPITE = 0.5;
const DUEL = 2;
const DUEL_REST = 0.5;
const SUNDERING_CHANCE = 0.7;
const SUNDERING = 0.5;
const SUNDERING_REACH = 50;
const EXECUTIONER = 1.6;
/** Stunning's chance: at 0.75 its stun cost 3-4% of his damage (HOR-3516). */
const STUNNING_CHANCE = 0.9;
const STUNNING = 0.4;
const SANCTUARY_WIDER_REACH = 1.6;
const SANCTUARY_WIDER = 0.65;
const HALLOWED = 2;
const CONSECRATE = 0.35;
const ASCENSION_SOULS = 12;
const ASCENSION_RADIUS = 120;
const ASCENSION = 40;
const SACRAMENT = 8;
/** Conversion's Redeemed. */
/** The buff and defensive auras' scales. */
const CROWD_REACH = 200;
const CROWD = 10;
const DUEL_REACH = 300;
const MIGHT_DUEL = 1.4;
const MIGHT_REST = 0.6;
const RALLY = 0.7;
/**
 * Might's Rally and Prayer's Benediction keep this much of the aura for him (HOR-3516): they help Conversion's monsters
 * alone, 1 to 3 at once, and at 0.7 Rally had 1% of Might's picks, Benediction 1 run.
 */
const MIGHT_RALLY = 0.9;
const BENEDICTION = 0.9;
/** Benediction heals each converted monster this share of its life a second: Prayer's own 25 life a second was nothing to them. */
const BENEDICTION_HEAL = 0.04;
/**
 * Fanaticism's Bloodlust and Defiance's Last Stand above their 50% and 40% of life (HOR-3516): at half they broke even only
 * with a third of the fight below it, and had 1% and 14% of picks. At 0.85 they break even with an eighth of it.
 */
const LOW_LIFE_REST = 0.85;
/** Steadfast's share: at half Concentration it was 0.72-0.74 times none (HOR-3516). */
const STEADFAST = 0.9;
/** Rebuke's share of Defiance (HOR-3516): at half it gave up about 10 Damage Reduced for the shove. */
const REBUKE = 0.75;
const BLOODRUSH = 0.05;
const BLOODRUSH_REACH = 250;
const BLOODRUSH_FADE = 3;
const MOMENTUM_TIME = 6;
const MOMENTUM_REST = 2;
const LOW_LIFE = 0.4;
const STRIDE_REACH = 120;
const BULWARK = 0.4;
const BULWARK_EACH = 0.15;
const REBUKE_KNOCK = 30;
const VIGIL = 2.5;
const RESERVE_LIFE = 0.6;
const RESERVE_MOST = 8;
const SHARED = 0.6;
const PURGE_EVERY = 4;
const RAPTURE_TIME = 5;
const RAPTURE_REACH = 300;
/** How much further than the reaches above the slain are watched for (countSlain): how far one may walk in a frame. */
const WATCH_MARGIN = 60;
const CONTEMPLATION = 0.004;
const ABSORB = 0.1;
const SALVATION_ABSORB = 0.06;
const RETORT = 20;
const RETORT_REACH = 100;
const RETORT_REST = 2;
const SALVATION_LOW = 1.5;

/** What his aura modifiers keep from frame to frame (HOR-2581, auraMods). */
interface AuraModState {
  /** What each scaled aura has added to his stats beyond its own, to take back as it changes. */
  applied: { might: number; concentration: number; fanaticism: number; haste: number; vigor: number; defiance: number; defianceDefense: number; prayer: number; meditation: number; steadfast: number; resist: Partial<Record<AuraId, number>> };
  kills: number;
  lastKill: number;
  fighting: number;
  lastFight: number;
  bank: number;
  purge: number;
  raptureUntil: number;
  souls: number;
  trail: number;
  retort: number;
  counted: WeakSet<Enemy>;
  /** The living near him at the last count of the slain (countSlain): one slain after it is still found once compacted away. */
  watched: Enemy[];
}
const newAuraMods = (): AuraModState => ({
  applied: { might: 0, concentration: 0, fanaticism: 0, haste: 1, vigor: 0, defiance: 0, defianceDefense: 0, prayer: 0, meditation: 0, steadfast: 0, resist: {} },
  kills: 0,
  lastKill: -Infinity,
  fighting: 0,
  lastFight: -Infinity,
  bank: 0,
  purge: 0,
  raptureUntil: -Infinity,
  souls: 0,
  trail: 0,
  retort: 0,
  counted: new WeakSet(),
  watched: [],
});

const RESIST_ELEMENT: Partial<Record<AuraId, Element>> = { resistFire: 'fire', resistCold: 'cold', resistLightning: 'lightning' };

/**
 * His auras' modifiers, every frame (HOR-2581): each scaled aura's share of his stats set to what its option makes it
 * now (by the crowd, a boss near, his life, the fight), the change from last frame applied; and what the options do as
 * the fight goes (Holy Fire's trail, Cleansing's purge, Prayer's reserve, his converted rallied). The slain are counted
 * in update() (countSlain). Each option is his on his own aura alone, never on another unit's lifting him (auraOption).
 */
function auraMods(world: World, f: Field, levels: Auras['levels'], dt: number) {
  const { player } = world;
  const m = f.mods;
  const a = m.applied;
  const opt = (id: AuraId) => auraOption(world, id, levels[id]);
  const low = player.life < LOW_LIFE * player.maxLife;
  const crowd = () => 0.5 + Math.min(1, enemiesWithin(world, player.x, player.y, CROWD_REACH).length / CROWD);
  const elite = () => enemiesWithin(world, player.x, player.y, DUEL_REACH).some((e) => e.rank !== 'normal');
  if (world.time - m.lastKill > BLOODRUSH_FADE) m.kills = 0;
  if (inReach(world, REACH + 20).length) {
    m.fighting += dt;
    m.lastFight = world.time;
  } else if (world.time - m.lastFight > MOMENTUM_REST) m.fighting = 0;

  const scale = (key: 'might' | 'concentration' | 'fanaticism' | 'vigor' | 'defiance' | 'defianceDefense' | 'prayer' | 'meditation', share: number, of: number, set: (delta: number) => void) => {
    const extra = (share - 1) * of;
    set(extra - a[key]);
    a[key] = extra;
  };
  const might = opt('might');
  const mightShare = !levels.might ? 1 : might === 'crowd' ? crowd() : might === 'duel' ? (elite() ? MIGHT_DUEL : MIGHT_REST) : might === 'rally' ? MIGHT_RALLY : 1;
  scale('might', mightShare, mightDamage(levels.might ?? 0), (d) => (player.mastery.physical += d));
  const conc = opt('concentration');
  const concShare = !levels.concentration
    ? 1
    : conc === 'bloodrush'
      ? Math.min(1.5, 0.5 + BLOODRUSH * m.kills)
      : conc === 'momentum'
        ? 0.5 + Math.min(1, m.fighting / MOMENTUM_TIME)
        : conc === 'steadfast'
          ? STEADFAST
          : 1;
  scale('concentration', concShare, concentrationDamage(levels.concentration ?? 0), (d) => (player.mastery.physical += d));
  // Blessed Hammer's and Zakarum's Hand's share of it goes with it (hammerPower).
  aurasOf(player).concentration = concShare;
  // Steadfast: nothing chills him. Cannot Be Frozen keeps chills and freezes off as they land (playerAfflictions.ts),
  // and a monster's Holy Freeze, which no hit brings, is cleared after the monsters have moved, before he next does.
  const steadfast = levels.concentration && conc === 'steadfast' ? 1 : 0;
  player.cannotBeFrozen = (player.cannotBeFrozen ?? 0) + steadfast - a.steadfast;
  a.steadfast = steadfast;
  if (steadfast) {
    const af = world.afflictions;
    af.chill = 0;
    af.frozen = 0;
    af.holyFreezeLeft = 0;
  }
  const fan = opt('fanaticism');
  // Duel is Might's trade (HOR-2990): 40% stronger near an elite or a boss, 40% weaker otherwise, where it was full
  // strength near one and half away, never better than no option.
  const fanShare = !levels.fanaticism ? 1 : fan === 'crowd' ? crowd() : fan === 'bloodlust' ? (player.life < 0.5 * player.maxLife ? 2 : LOW_LIFE_REST) : fan === 'duel' ? (elite() ? MIGHT_DUEL : MIGHT_REST) : 1;
  scale('fanaticism', fanShare, fanaticDamage(levels.fanaticism ?? 0), (d) => (player.mastery.physical += d));
  // Its haste: the share of its own, as a factor on his cast speed beside the one apply() set.
  const full = fanaticism(levels.fanaticism ?? 0);
  const haste = full / (1 + (full - 1) * fanShare);
  player.castSpeed *= haste / a.haste;
  a.haste = haste;
  const vigor = opt('vigor');
  const vigorShare = !levels.vigor ? 1 : vigor === 'stride' ? (enemiesWithin(world, player.x, player.y, STRIDE_REACH).length ? 0 : 2) : vigor === 'flight' ? (low ? 2 : 0.5) : vigor === 'rally' ? RALLY : 1;
  scale('vigor', vigorShare, vigorOf(levels.vigor ?? 0), (d) => addVelocity(player, d));
  // Might's and Vigor's Rally: his converted lifted and hastened while it's on, and no longer once it's off.
  if (f.converted.length) {
    const r = rally(world, levels);
    for (const c of f.converted) refreshMinion(c.minion, { life: c.minion.maxLife, damage: c.damage * r.damage, speed: c.speed * r.speed });
  }
  const defy = opt('defiance');
  const defyShare = !levels.defiance ? 1 : defy === 'lastStand' ? (low ? 2 : LOW_LIFE_REST) : defy === 'bulwark' ? BULWARK + BULWARK_EACH * inReach(world, REACH + 10).length : defy === 'rebuke' ? REBUKE : 1;
  scale('defiance', defyShare, defiance(levels.defiance ?? 0), (d) => (player.damageReduced = (player.damageReduced ?? 0) + asReduced(d)));
  scale('defianceDefense', defyShare, defianceDefense(levels.defiance ?? 0), (d) => (player.defensePercent = (player.defensePercent ?? 0) + d));
  const prayer = opt('prayer');
  const regen = prayerRegen(levels.prayer ?? 0);
  let prayerShare = !levels.prayer ? 1 : prayer === 'vigil' ? (low ? VIGIL : 0.5) : prayer === 'benediction' ? BENEDICTION : 1;
  if (levels.prayer && prayer === 'reserve') {
    if (player.life > RESERVE_LIFE * player.maxLife) {
      m.bank = Math.min(RESERVE_MOST * regen, m.bank + regen * dt);
      prayerShare = 0;
    } else if (m.bank > 0) {
      player.life = Math.min(player.maxLife, player.life + m.bank);
      m.bank = 0;
    }
  }
  scale('prayer', prayerShare, regen, (d) => (player.regen += d));
  // Benediction and Cleansing's Shared: his converted mend too, Benediction's by a share of each one's life.
  const blessed = levels.prayer && prayer === 'benediction' ? BENEDICTION_HEAL : 0;
  const mends = levels.cleansing && opt('cleansing') === 'shared' ? regen * 0.5 + 1 : 0;
  if (mends || blessed) for (const c of f.converted) c.minion.life = Math.min(c.minion.def.life, c.minion.life + (mends + blessed * c.minion.def.life) * dt);
  const med = opt('meditation');
  const medShare = !levels.meditation ? 1 : med === 'rapture' ? (world.time < m.raptureUntil ? 2 : 0.5) : med === 'contemplation' ? 0 : 1;
  scale('meditation', medShare, meditationFcr(levels.meditation ?? 0), (d) => addFcr(player, d));
  if (levels.meditation && med === 'contemplation') player.life = Math.min(player.maxLife, player.life + CONTEMPLATION * player.maxLife * dt);
  // The resist auras' and Salvation's resistance under Absorb, Retort and Last Stand. The resist auras' Absorb gives
  // up Retort's 20 points (HOR-3484): it gave up half the aura, which under Hell's -100 left him far below the cap, so
  // he took about three times the element's damage for a heal of a tenth of it.
  // Salvation's Last Stand costs nothing above 40% life (HOR-3483): its Absorb costs nothing, and at 60% of the aura
  // above it, under Hell's -100, he took about twice the elements' damage there, so 1% of Salvation's picks took it.
  for (const id of ['resistFire', 'resistCold', 'resistLightning', 'salvation'] as const) {
    const level = levels[id] ?? 0;
    const mod = level ? opt(id) : undefined;
    const of = id === 'salvation' ? salvationOf(level) : resistOf(level);
    const extra = !mod ? 0 : (mod === 'absorb' && id !== 'salvation') || mod === 'retort' ? -RETORT : mod === 'lastStand' && low ? (SALVATION_LOW - 1) * of : 0;
    const was = a.resist[id] ?? 0;
    if (extra !== was) {
      const elements: Element[] = id === 'salvation' ? ['fire', 'cold', 'lightning'] : [RESIST_ELEMENT[id]!];
      for (const element of elements) (player.resist ??= {})[element] = (player.resist[element] ?? 0) + extra - was;
      a.resist[id] = extra;
    }
  }
  // The resist auras' and Salvation's Absorb: the share of each element's hit that heals him (struckAuras), kept on him
  // for the Defense page too (HOR-7077).
  const heals: Partial<Record<Element, number>> = {};
  for (const id of ['resistFire', 'resistCold', 'resistLightning', 'salvation'] as const) {
    if (!levels[id] || opt(id) !== 'absorb') continue;
    const elements: Element[] = id === 'salvation' ? ['fire', 'cold', 'lightning'] : [RESIST_ELEMENT[id]!];
    for (const element of elements) heals[element] = (heals[element] ?? 0) + (id === 'salvation' ? SALVATION_ABSORB : ABSORB);
  }
  if (Object.keys(heals).length) player.auraAbsorb = heals;
  else delete player.auraAbsorb;
  // Cleansing's Purge: all at once, every so often.
  if (levels.cleansing && opt('cleansing') === 'purge' && (m.purge -= dt) <= 0) {
    m.purge = PURGE_EVERY;
    const af = world.afflictions;
    af.poison.left = 0;
    af.chill = 0;
    af.amplify = 0;
    af.decrepify = 0;
  }
  // Holy Fire's Trail: the ground he walks burns.
  if (levels.holyFire && option(world, 'holyFire') === 'trail' && (m.trail -= dt) <= 0) {
    m.trail = FIRE_TRAIL_EVERY;
    const tick = holyFireHit(world, levels.holyFire) * (ZONE_TICK / AURA_PULSE);
    world.source = 'holyFire';
    dealAs(world, 'fire', () => spawnZone(world, player.x, player.y, 30, tick, FIRE_TRAIL_TIME, 'firesmall'));
  }
  // What answers a hit on him: Thorns' Spite, Defiance's Rebuke, the resist auras' and Salvation's Absorb and Retort.
  // Hooked only while one of them is picked, so a hero without (a restored one before a frame) is the same.
  const struck = STRUCK_OPTIONS.some(([id, mods]) => levels[id] && mods.includes(opt(id) ?? ''));
  if (struck) (player.onStruck ??= {}).paladinAuras = struckAuras;
  else if (player.onStruck) delete player.onStruck.paladinAuras;
}

/**
 * What Might's and Vigor's Rally make of his converted's blow and pace now (HOR-2581): Might's whole lift and Vigor's
 * whole haste while his own aura has it on, none otherwise.
 */
function rally(world: World, levels: Auras['levels']) {
  return {
    damage: auraOption(world, 'might', levels.might) === 'rally' ? 1 + mightDamage(levels.might ?? 0) : 1,
    speed: auraOption(world, 'vigor', levels.vigor) === 'rally' ? 1 + vigorOf(levels.vigor ?? 0) / 100 : 1,
  };
}

/**
 * The slain near him (HOR-2581): Concentration's Bloodrush counts them, Meditation's Rapture the elites and bosses,
 * Holy Fire's Pyre bursts each slain in it. In update(), with Redemption, after his pulses, Sanctuary, his converted
 * and his timers have struck; and through those near him at the last count (`watched`), so what his mercenary and
 * gear's skills slay after it, gone from the field by the next, is counted then. Each once.
 */
function countSlain(world: World, f: Field) {
  const { player } = world;
  const m = f.mods;
  const levels = auraLevels(player);
  const fire = levels.holyFire ?? 0;
  const pyre = fire && option(world, 'holyFire') === 'pyre' ? holyFireHit(world, fire) * PYRE_PULSE : 0;
  const source = world.source;
  // A Pyre's burst may slay more: they're found on the next pass.
  for (let fresh = true; fresh; ) {
    fresh = false;
    for (const e of [...world.enemies, ...m.watched]) {
      if (!e.dead || e.life > 0 || e.rank === 'breakable' || m.counted.has(e)) continue;
      m.counted.add(e);
      const d = SimMath.hypot(e.x - player.x, e.y - player.y);
      if (d <= BLOODRUSH_REACH) {
        m.kills++;
        m.lastKill = world.time;
      }
      if (e.rank !== 'normal' && d <= RAPTURE_REACH) m.raptureUntil = world.time + RAPTURE_TIME;
      if (pyre && d <= holyFireRadius(fire)) {
        world.source = 'holyFire';
        dealAs(world, 'fire', () => besides(world, e, PYRE_MOST, PYRE_REACH).forEach((o) => damageEnemy(world, o, pyre)));
        fresh = true;
      }
    }
  }
  world.source = source;
  m.watched = enemiesWithin(world, player.x, player.y, Math.max(BLOODRUSH_REACH, RAPTURE_REACH, fire ? holyFireRadius(fire) : 0) + WATCH_MARGIN);
}

/** The aura options struckAuras answers for. */
const STRUCK_OPTIONS: [AuraId, string[]][] = [
  ['thorns', ['spite']],
  ['defiance', ['rebuke']],
  ['resistFire', ['absorb', 'retort']],
  ['resistCold', ['absorb', 'retort']],
  ['resistLightning', ['absorb', 'retort']],
  ['salvation', ['absorb']],
];

/**
 * The blow a physical hit that took `taken` off him carried as it reached him, before his Defense, Damage Reduced and
 * gear's Defense vs. Missile (combat.ts takeHit): what Thorns gives back its share of (enemies.ts onMeleeHit).
 */
function blowOf(world: World, taken: number) {
  const { player } = world;
  const share = player.damageTaken * physicalTaken(player, cursedResist(world), terrorCaps(world)) * (player.physicalExposed ?? 1) * (player.missileTaken ?? 1);
  return share > 0 ? taken / share : 0;
}

/** His auras' modifiers that answer a hit landing on him (Player.onStruck, HOR-2581). */
function struckAuras(world: World, taken: number, element: Element | null, by: Enemy | null, blow: Blow | null) {
  const { player } = world;
  const f = fields.get(world);
  if (!f) return;
  const levels = auraLevels(player);
  const opt = (id: AuraId) => auraOption(world, id, levels[id]);
  const physical = !element || element === 'physical';
  // Spite: a missile's blow given back as Thorns gives a melee one back (thorns), at half: its physical part.
  if (by && !by.dead && blow?.kind === 'missile' && physical && opt('thorns') === 'spite') {
    const back = blowOf(world, taken) * thornsShare(levels.thorns!) * power(world, 'physical') * SPITE;
    dealAs(world, 'physical', () => damageEnemy(world, by, back));
  }
  // Rebuke: each melee blow once, whatever its parts.
  if (by && !by.dead && blow?.kind === 'melee' && blow.first && opt('defiance') === 'rebuke') knockBack(world, by, player, REBUKE_KNOCK);
  if (physical) return;
  const id = element === 'fire' ? 'resistFire' : element === 'cold' ? 'resistCold' : element === 'lightning' ? 'resistLightning' : null;
  const mod = id ? opt(id) : undefined;
  const absorb = player.auraAbsorb?.[element!] ?? 0;
  if (absorb) player.life = Math.min(player.maxLife, player.life + taken * absorb);
  if (mod === 'retort' && world.time >= f.mods.retort) {
    f.mods.retort = world.time + RETORT_REST;
    const { x, y } = player;
    dealAs(world, element!, () => damageArea(world, x, y, RETORT_REACH, taken));
    flash(world, 0.25, x, y, (g) => g.circle(0, 0, RETORT_REACH).stroke({ width: 3, color: 0xfff0c0 }));
  }
}

// ——— The class ———

export const paladin = defineClass({
  id: 'paladin',
  name: 'Paladin',
  token: 'PA',
  // A short sword and buckler, the way every Paladin starts the game; Holy Shield and Smite need the shield.
  weaponClass: '1HS',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  // His block (BL), with no shield worn too: Holy Shield blesses the buckler he's drawn with (combat.ts blockChance).
  extraModes: ['BL'],
  castTime: CAST_TIME,
  soundRules: {
    'blessedHammer.travel': { max: 2, duration: 1.6 },
    'blessedHammer.hit': { max: 2, gap: 0.12 },
    'holyBolt.travel': { duration: 1.1 },
    'holyBolt.hit': { max: 2, gap: 0.1 },
    'zeal.cast': { max: 1, gap: 0.25 },
    'smite.cast': { max: 1, gap: 0.2 },
    'fistOfTheHeavens.travel': { max: 2, duration: 1 },
  },

  skills: {
    // Each hammer spirals out around him, hitting everything it passes once (spiralFly steers it).
    blessedHammer: {
      name: 'Blessed Hammer',
      element: 'magic',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'blessedAim', perLevel: 14 }, { from: 'vigor', perLevel: 14 }],
      evolution: { passive: 'concentration', into: 'hammerOfZakarum' },
      cooldown: decay(1, 0.93),
      describe: (l, c = l) => `${plural(hammerCount(c), 'hammer')} ${agree(hammerCount(c), 'spirals', 'spiral')} out around you for ${hammerDamage(l)} damage to all ${agree(hammerCount(c), 'it passes', 'they pass')}.`,
      // Its hammers; each hits every monster it passes once (a boss again as it winds through).
      damage: (w, l) => ({ min: hammerHit(w, l), hits: hammerCount(l), per: 'a hammer' }),
      cast(world, l) {
        field(world);
        const shape = hammerShape(option(world, 'blessedHammer'), hammerHit(world, l), { life: 1.9, speed: 300, growth: 85, orbit: HAMMER_ORBIT });
        throwHammers(world, hammerCount(l) + (option(world, 'blessedHammer') === 'swarm' ? SWARM_MORE : 0), shape.damage, shape);
        return true;
      },
    },
    holyBolt: {
      name: 'Holy Bolt',
      element: 'magic',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'blessedHammer', perLevel: 50 }, { from: 'fistOfTheHeavens', perLevel: 50 }],
      evolution: { passive: 'holyShock', into: 'fistOfTheHeavens' },
      cooldown: decay(1.1, 0.93),
      describe: (l, c = l) =>
        `Fires ${plural(holyBoltCount(c), 'bolt')} of holy light that ${agree(holyBoltCount(c), 'pierces', 'pierce')} ${holyBoltPierce(c)}, for ${holyBoltDamage(l)} damage (double to the undead).`,
      gearDescribe: (d2) => `Fires a bolt of holy light at the undead for ${holyBoltDamage(gearLevel(d2, 8))} damage.`,
      // A bolt on a living monster; on the undead it hits double (holyBoltFly), and the ones it pierces come on top.
      damage: (w, l) => ({ min: holyBoltHit(w, l), hits: holyBoltCount(l), per: 'a bolt' }),
      cast(world, l) {
        field(world);
        const { player } = world;
        // An item's proc or charge is D2's (HOR-5884): one bolt (skills.txt srvmissile holybolt) at an undead, the one its
        // proc rolled on or the nearest, that hurts the undead alone (holyBoltFly) and stops on the first. A "+N" line's
        // is his own at that level, with no option.
        if (castingFromCharge(world)) {
          const on = world.procTarget;
          const [t] = on && !on.dead && on.type.undead ? [on] : nearestEnemies(world, Infinity, TARGET_RANGE).filter((e) => e.type.undead);
          if (!t) return false;
          holyBolt(world, angleTo(player, t), holyBoltHit(world, l), 0);
          spawnMissile(world, 'cast_undead', player.x, player.y, { follow: player });
          return true;
        }
        // Fan (HOR-2581): a fan of bolts, each less; Lance: one slow heavy bolt at the toughest; Ricochet: bounces as it would pierce.
        const mod = option(world, 'holyBolt');
        const damage = holyBoltHit(world, l);
        if (mod === 'lance') {
          const t = toughestOf(nearestEnemies(world, 60, TARGET_RANGE));
          if (!t) return false;
          holyBolt(world, angleTo(player, t), damage * holyBoltCount(l) * BOLT_LANCE, 0, BOLT_LANCE_SPEED, true);
          spawnMissile(world, 'cast_undead', player.x, player.y, { follow: player });
          return true;
        }
        if (mod === 'fan') {
          const [t] = nearestEnemies(world, 1, TARGET_RANGE);
          if (!t) return false;
          for (let i = 0; i < BOLT_FAN; i++) holyBolt(world, angleTo(player, t) + (i / (BOLT_FAN - 1) - 0.5) * BOLT_FAN_SPREAD, damage * BOLT_FAN_SHARE, holyBoltPierce(l));
          spawnMissile(world, 'cast_undead', player.x, player.y, { follow: player });
          return true;
        }
        const targets = volley(nearestEnemies(world, holyBoltCount(l), TARGET_RANGE), holyBoltCount(l));
        for (const t of targets) holyBolt(world, angleTo(player, t), damage * (mod === 'ricochet' ? BOLT_RICOCHET : 1), holyBoltPierce(l), undefined, false, mod === 'ricochet');
        // skills.txt castoverlay: the holy cloud he calls the bolt from.
        if (targets.length) spawnMissile(world, 'cast_undead', player.x, player.y, { follow: player });
        return targets.length > 0;
      },
    },
    // A flurry of A1 swings at whatever is in reach, played over his run. As D2's (SrvDo013, HOR-1259) its blows go
    // round the monsters in reach, the toughest first, each finding them again: a monster alone takes them all, and
    // one that falls is passed by. On a boss every blow goes in, as Fury's do (the pack around him is the hammers').
    // No knockback, as D2's Zeal has none (HOR-1155): its nudges pushed the pack out of his hammers' and auras' reach.
    zeal: {
      growth: zealDamage,
      name: 'Zeal',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'sacrifice', perLevel: 12 }],
      mode: 'A1',
      evolution: { passive: 'might', into: 'fanaticZeal' },
      cooldown: decay(0.9, 0.94),
      describe: (l, c = l) =>
        `${plural(zealHits(c), 'swift blow')} hit the monsters in reach for ${weaponBonus(zealPercent(d2Level(Math.min(l, ZEAL_LEVELS), ZEAL_LEVELS)))} weapon damage each.`,
      damage: (w, l) => ({ min: zealHit(w, l), hits: zealHits(l), per: 'a blow', crits: true }),
      cast(world, l) {
        field(world);
        if (inReach(world).length === 0) return false;
        // Cleave (HOR-2581): the 2 nearest beside each blow's mark too; Focus: every blow on the toughest until it falls.
        const mod = option(world, 'zeal');
        const damage = zealHit(world, l) * (mod === 'cleave' ? ZEAL_CLEAVE_BLOW : mod === 'focus' ? ZEAL_FOCUS : mod === 'holyEdge' ? ZEAL_EDGE : 1);
        const hits = zealHits(l);
        const gap = (CAST_TIME * castShare(world.player)) / hits;
        // Focus's mark: the toughest, held until it falls or steps out of reach, as Passion's.
        let held: Enemy | null = null;
        for (let i = 0; i < hits; i++) {
          schedule(world, i * gap, () => {
            const near = inReach(world);
            if (mod === 'focus' && (!held || held.dead || !near.includes(held))) held = toughest(near);
            const first = mod === 'focus' ? held : toughest(near);
            if (!first) return;
            const round = isBoss(first) || mod === 'focus' ? [first] : [first, ...near.filter((e) => e !== first)];
            const mark = round[i % round.length];
            strike(world, mark, damage);
            if (mod === 'cleave') for (const e of besides(world, mark, 2, REACH + 20)) spill(world, e, damage * ZEAL_CLEAVE);
          });
        }
        return true;
      },
    },
    // A dash through the monsters in his way (startDash and dashOn), ending in a blow.
    charge: {
      growth: chargeDamage,
      name: 'Charge',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'vigor', perLevel: 20 }, { from: 'might', perLevel: 20 }],
      evolution: { passive: 'vigor', into: 'holyCharge' },
      cooldown: decay(4.5, 0.92),
      describe: (l) => `Charges through the monsters in your path for ${weaponBonus(cardShare(100, 25, l, CHARGE_LEVELS))} weapon damage each, then attacks.`,
      // The monster he charges at: struck as he runs through it, and by the blow at the end. Those in his way on the
      // dash come on top.
      damage: (w, l) => ({ min: chargeHit(w, l), max: chargeHit(w, l) * CHARGE_BLOW, hits: 2, per: 'a hit or the end blow', crits: true }),
      cast(world, l) {
        const f = field(world);
        if (f.dash) return false;
        // Faster Run/Walk and Vigor carry him further.
        const course = chargeCourse(world, world.player.speed * 1.4);
        if (!course) return false;
        // Arrival (HOR-2581): the end blow a holy blast round him; Lance: the end blow harder on an elite or a boss, and
        // stunning; Trail: his path burns, the dash's hits less, out and home.
        const mod = option(world, 'charge');
        const damage = chargeHit(world, l);
        const dashing = damage * (mod === 'trail' ? CHARGE_TRAIL : 1);
        const home = steering(world.player) ? null : { x: world.player.x, y: world.player.y };
        startDash(world, f, course, dashing, (w) => {
          chargeBlow(w, damage * CHARGE_BLOW, mod === 'lance', mod === 'lance' ? CHARGE_LANCE : 1);
          if (mod === 'arrival') {
            const { x, y } = w.player;
            const mark = toughest(inReach(w, REACH + 10));
            dealAs(w, 'magic', () => enemiesWithin(w, x, y, ARRIVAL_RADIUS).forEach((e) => e !== mark && damageEnemy(w, e, damage * CHARGE_BLOW * ARRIVAL)));
            spawnMissile(w, 'cast_undead', x, y);
          }
          const back = home && SimMath.hypot(home.x - w.player.x, home.y - w.player.y);
          if (home && back && back >= CHARGE_MIN && !steering(w.player)) {
            schedule(w, 0.12, () => !f.dash && startDash(w, f, { dx: (home.x - w.player.x) / back, dy: (home.y - w.player.y) / back, length: back }, dashing, () => {}, l));
          }
        }, l);
        return true;
      },
    },
    // A buff, D2's (holyShield() keeps it): more Chance to Block on his shield, more Defense, and a smite at what he
    // blocks. Cast with his SC, as skills.txt's `anim` has it (HOR-199; it used to raise his shield, BL).
    holyShield: {
      name: 'Holy Shield',
      element: 'magic',
      tree: 1,
      maxLevel: SHIELD_LEVELS,
      evolution: { passive: 'defiance', into: 'exile', keeps: true },
      cooldown: decay(12, 0.97),
      describe: (l, c = l) =>
        `For ${shieldDuration(c)}s your shield has +${shieldBlock(c)}% Chance to Block and +${shieldDefense(c, 0)}% Defense, and smites what you block for ${shieldSmite(l)}. Smite hits harder.`,
      // The smite at each blow or missile it blocks (smiteBack, strike(): it can crit).
      damage: (w, l) => ({ min: smiteBackHit(w, shieldSmite(l)), per: 'a smite at what it blocks', crits: true, struck: true }),
      cast(world, l) {
        const f = field(world);
        f.shieldUntil = world.time + shieldDuration(l);
        // Its whole block: Retribution's cost is holyShield()'s, from the option on now (HOR-2581).
        f.block = shieldBlock(l);
        f.level = l;
        // The smite lands at a block, after the cast has put world.synergy back: it keeps the cast's, gear's +skills
        // raising it as D2's soft points do (HOR-1033). smiteBack prices it on synergy 1.
        f.smite = shieldSmite(l) * (world.synergy ?? 1);
        spawnMissile(world, 'healing', world.player.x, world.player.y, { follow: world.player });
        return true;
      },
    },
    // His shield bash (S1): one heavy blow at the toughest monster in reach that throws it back and stops it attacking.
    smite: {
      growth: smiteDamage,
      name: 'Smite',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      mode: 'S1',
      evolution: { passive: 'fanaticism', into: 'almaNegra' },
      cooldown: () => SMITE_TIME,
      describe: (l) => `Your shield bashes the toughest monster in reach for ${smiteDamage(l)} damage, stunning and knocking it back.`,
      // Without Holy Shield; with it up, SHIELD_SMITE times this (a state of the fight, not of the hero).
      damage: (w, l) => ({ min: smiteHit(w, l), per: 'a bash', crits: true }),
      cast(world, l) {
        const f = field(world);
        const target = toughest(inReach(world, REACH + 8));
        if (!target) return false;
        const shield = world.time <= f.shieldUntil ? SHIELD_SMITE : 1;
        // Rebound (HOR-2581): the thrown monster strikes those it flies into; Pin: no knockback, a longer stun, it takes more.
        const mod = option(world, 'smite');
        const damage = smiteHit(world, l, shield) * (mod === 'rebound' ? REBOUND_BASH : mod === 'holyEdge' ? SMITE_EDGE : 1);
        schedule(world, CAST_TIME * castShare(world.player) * 0.4, () => {
          strike(world, target, damage, mod === 'pin' ? 0 : 50);
          target.attackCooldown = Math.max(target.attackCooldown, STUN[target.rank] * (mod === 'pin' ? 2 : 1));
          if (mod === 'pin' && !target.dead) curse(world, target, PIN, PIN_TIME, undefined, 'pin');
          if (mod === 'rebound') schedule(world, 0.15, () => besides(world, target, REBOUND_MOST, REBOUND_REACH).forEach((e) => spill(world, e, damage * REBOUND)));
        });
        return true;
      },
    },
    // A heavy swing (A1) at the toughest monster in reach, paid for in his own blood (sacrificeLife), as D2's is.
    sacrifice: {
      growth: sacrificeDamage,
      name: 'Sacrifice',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [...SACRIFICE_SYNERGIES],
      mode: 'A1',
      evolution: { passive: 'redemption', into: 'bloodrise' },
      cooldown: sacrificeRecharge,
      describe: (l) =>
        `Strikes the toughest in reach for ${weaponBonus(cardShare(180, 15, l, SACRIFICE_LEVELS))} weapon damage, costing ${pct(SACRIFICE_COST)}% of your life (none below ${pct(SACRIFICE_HOLD)}%).`,
      damage: (w, l) => ({ min: sacrificeHit(w, l), per: 'a blow', crits: true }),
      cast(world, l) {
        field(world);
        // Bloodletting (HOR-2581): the spurt strikes the nearest round its mark; Martyr: dearer, harder the lower he
        // is; Atonement: free, never held back, weaker.
        const mod = option(world, 'sacrifice');
        if (mod !== 'atonement' && held(world, mod)) return false;
        const target = toughest(inReach(world, REACH + 8));
        if (!target) return false;
        const damage = sacrificeHit(world, l) * sacrificeShare(world, mod);
        schedule(world, CAST_TIME * castShare(world.player) * 0.4, () => {
          if (target.dead) return;
          strike(world, target, damage, 20);
          if (mod === 'bloodletting') for (const e of besides(world, target, BLOODLETTING_MOST, BLOODLETTING_REACH)) spill(world, e, damage * BLOODLETTING);
          if (mod !== 'atonement') sacrificeLife(world, target, mod === 'martyr' ? MARTYR_COST : SACRIFICE_COST);
        });
        return true;
      },
    },
    // A swing (A1) whose blow bursts in fire, cold and lightning on the thickest pack in reach, a boss first (avenge).
    vengeance: {
      // Its shown hit's curve before the recipe: the weapon's blow and a part, as softScale measured it.
      growth: (l) => SHORT_SWORD_BLOW + vengeanceDamage(l),
      name: 'Vengeance',
      // Fire for gear's +elemental skills; each of its three parts is dealt, scaled and resisted as its own element.
      // D2's EType is cold: kept fire, as cold would take +Fire Skills from the builds that raise it (HOR-3918,
      // docs/working.md: no nerfs from a D2 comparison).
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [...VENGEANCE_SYNERGIES],
      mode: 'A1',
      evolution: { passive: 'conviction', into: 'rusthandle' },
      cooldown: decay(1.6, 0.93),
      describe: (l) =>
        `Strikes the thickest pack in reach with ${vengeanceDamage(l)} fire, cold and lightning damage added, half to those beside.`,
      // Its three parts on the monster struck, each at its element's attack power as it lands, with no synergy then
      // (they're in the blow); damageEnemy(), so no crits. The weapon's blow under them, and half of each on those
      // beside it, come on top.
      damage: (w, l) => {
        const shares = vengeanceShares(w);
        const parts = [vengeanceWeapon(w), ...VENGEANCE_ELEMENTS.map((element, i) => vengeancePart({ player: w.player }, vengeanceBlow(w, l) * shares[i], element))];
        return { min: Math.min(...parts), max: Math.max(...parts), hits: parts.length, per: 'a blow or a burst of fire, cold or lightning' };
      },
      cast(world, l) {
        field(world);
        const [target] = packMarks(world, inReach(world, REACH + 8), 1);
        if (!target) return false;
        const damage = vengeanceBlow(world, l);
        const shares = vengeanceShares(world);
        const weapon = vengeanceWeapon(world);
        const mod = option(world, 'vengeance');
        schedule(world, CAST_TIME * castShare(world.player) * 0.4, () => avenge(world, target, damage, shares, weapon, mod));
        return true;
      },
    },
    // Cast (SC) every so often: the strongest ordinary monster near him fights for him for a while (convert). No
    // `damage`: the converted hit with their own damage on top of Conversion's, so it hangs on the monster it turns.
    conversion: {
      name: 'Conversion',
      element: 'magic',
      tree: 1,
      maxLevel: 8,
      cooldown: decay(7, 0.93),
      describe: (l) =>
        `The strongest monster near you, never an elite or a boss, fights for you for ${conversionTime(l)}s, up to ${conversionCap(l)} at once.`,
      cast(world, l) {
        const f = field(world);
        // Legion (HOR-2581): twice as many, each half as long; Fealty: a champion too, one at a time (convert).
        const mod = option(world, 'conversion');
        if (f.converted.length >= (mod === 'legion' ? 2 * conversionCap(l) : conversionCap(l))) return false;
        return convert(world, f, l);
      },
    },

    // Evolutions: one level, replace their base skill when a chest evolves it.
    // Blessed Hammer with Concentration. D2 has no skill above it, so it takes the name of Zakarum's Hand, D2's unique
    // Rune Scepter that grants Blessed Hammer.
    hammerOfZakarum: {
      name: "Zakarum's Hand",
      element: 'magic',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      sound: 'blessedHammer',
      cooldown: () => 0.55,
      describe: () => '4 blessed hammers whirl around you, faster and wider, for 40 damage to all they pass.',
      damage: (w, l) => ({ min: zakarumHit(w, l), hits: 4, per: 'a hammer' }),
      cast(world, l) {
        field(world);
        const mod = option(world, 'hammerOfZakarum');
        const shape = hammerShape(mod, zakarumHit(world, l), { life: 1.8, speed: 420, growth: 105, orbit: ZAKARUM_ORBIT });
        throwHammers(world, mod === 'swarm' ? 4 + SWARM_MORE : 4, shape.damage, shape);
        return true;
      },
    },
    // D2's Fist of the Heavens: a bolt from the sky (the handofgod overlay) onto each target, then holy bolts burst out.
    fistOfTheHeavens: {
      name: 'Fist of the Heavens',
      element: 'lightning',
      tree: 1,
      maxLevel: 1,
      // Holy Bolt's its holy bolts (missiles.txt fistoftheheavensbolt), Holy Shock's its sky bolt (HOR-1041).
      synergies: [{ from: 'holyBolt', perLevel: 15, part: 'magic' }, { from: 'holyShock', perLevel: 7, part: 'lightning' }],
      // The tree's top: a level of Holy Bolt is D2's 2.5 points, as Meteor's Fire Bolt (HOR-2038; it was one).
      d2Synergies: true,
      evolved: true,
      cooldown: () => 1,
      describe: () => 'Lightning strikes the toughest monster and one more for 110, as holy bolts burst out for 30 each.',
      gearDescribe: (d2) =>
        `Lightning strikes the toughest monster and one more for ${Math.round(110 * gearFist(d2).sky)}, as holy bolts burst out for ${Math.round(30 * gearFist(d2).holy)} each to the undead.`,
      // Its two bolts from the sky; the 8 holy bolts bursting from each (fistHolyBolt) come on top.
      damage: (w, l) => ({ min: fistBolt(w, l), hits: 2, per: 'a lightning strike' }),
      cast(world, l, raised) {
        field(world);
        const toughest = nearestEnemies(world, Infinity, TARGET_RANGE).reduce<Enemy | null>((best, e) => (!best || toughness(e) > toughness(best) ? e : best), null);
        if (!toughest) return false;
        // Storm (HOR-2581): on 4 random monsters, each less, fewer holy bolts; Judgement: the toughest alone, harder;
        // Twin Strike: each struck again a moment later.
        const mod = option(world, 'fistOfTheHeavens');
        // A proc's or a charge's holy bolts are D2's at the item's level; a "+N" line's his own at that level (HOR-5884).
        const fromGear = castingFromCharge(world);
        const [other] = randomEnemies(world, 2, TARGET_RANGE).filter((e) => e !== toughest);
        // An item's strikes his two, the toughest and one more (HOR-5884, the owner: an item's counts are the class's own).
        const targets = mod === 'storm' ? randomEnemies(world, STORM_TARGETS, TARGET_RANGE) : mod === 'judgement' || !other ? [toughest] : [toughest, other];
        const bolt = fistBolt(world, l) * (mod === 'storm' ? STORM : mod === 'judgement' ? JUDGEMENT : 1);
        // An item's (HOR-5261): its holy bolts D2's at the item's level, their own curve and count (gearFist); its sky
        // bolt castAt has put at the item's level already.
        const gear = fromGear ? gearFist(gearD2Level(world, raised ?? l)) : null;
        const holy = fistHolyBolt(world, l) * (gear ? gear.holy / gear.sky : 1);
        const bolts = gear ? gear.bolts : mod === 'storm' ? STORM_BOLTS : mod === 'twinStrike' ? 4 : FIST_BOLTS;
        // Twin Strike: each struck again a moment later, each strike less, with half the holy bolts.
        const again = mod === 'twinStrike';
        for (const [i, { x, y }] of (again ? [...targets, ...targets] : targets).entries()) {
          const late = again && i >= targets.length ? TWIN_STRIKE_GAP : 0;
          spawnMissile(world, 'handofgod', x, y, { delay: late });
          // The bolt reaches the ground on the overlay's 6th frame.
          schedule(world, 0.22 + late, () => {
            damageArea(world, x, y, 55, bolt * (again ? TWIN_STRIKE : 1));
            // missiles.txt fistoftheheavensbolt is EType mag, not the sky bolt's lightning (HOR-1029). An item's hurt the
            // undead alone, as D2's (holyBolts, HOR-5884).
            for (let i = 0; i < bolts; i++) {
              dealAs(world, 'magic', () => {
                const bolt = shoot(world, 'fistOfTheHeavensBolt', x, y, (i / bolts) * Math.PI * 2, 260, {
                  damage: gear ? 0 : holy,
                  life: 0.9,
                  radius: 8,
                  pierce: gear ? 0 : 2,
                  missile: 'fistoftheheavensbolt',
                  sound: 'holyBolt',
                  ...(gear && { onFly: holyBoltFly }),
                });
                if (gear) {
                  boltDamage.set(bolt, holy);
                  undeadOnly.add(bolt);
                }
              });
            }
          });
        }
        return targets.length > 0;
      },
    },
    // Zeal with Might. D2 has no skill above Zeal, so it takes the name of Passion, D2's runeword that grants
    // Zeal.
    fanaticZeal: {
      growth: (l) => evolvedScale('fanaticZeal', l),
      name: 'Passion',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      mode: 'A1',
      sound: 'zeal',
      cooldown: () => 0.5,
      describe: () =>
        `6 frenzied blows of ${weaponBonus(zealPercent(20))} weapon damage hit the toughest monster in a wide reach until it falls, each sweeping ${pct(PASSION_CLEAVE)}% through those beside it.`,
      // Its sweep comes on top, as Frenzy's (barbarian.ts).
      damage: (w, l) => ({ min: passionHit(w, l), hits: 6, per: 'a blow', crits: true }),
      cast(world, l) {
        field(world);
        const reach = REACH + 34;
        let target = toughest(inReach(world, reach));
        if (!target) return false;
        // Sweep (HOR-2581): a wider, harder sweep, the blow less; Fervor: each blow on the same monster harder.
        const mod = option(world, 'fanaticZeal');
        const damage = passionHit(world, l) * (mod === 'sweep' ? PASSION_SWEEP_BLOW : mod === 'holyEdge' ? EDGE : 1);
        const gap = (CAST_TIME * castShare(world.player)) / 6;
        const f = field(world);
        for (let i = 0; i < 6; i++) {
          schedule(world, i * gap, () => {
            // The same monster until it falls or steps out of reach (HOR-1108: six blows on six random ones killed nothing).
            const near = inReach(world, reach);
            if (!target || target.dead || !near.includes(target)) target = toughest(near);
            if (!target) return;
            if (mod === 'fervor') f.fervor = f.fervor.target === target ? { target, stacks: Math.min(FERVOR_MOST, f.fervor.stacks + 1) } : { target, stacks: 0 };
            strike(world, target, damage * (mod === 'fervor' ? 1 + FERVOR * f.fervor.stacks : 1));
            const ax = target.x - world.player.x;
            const ay = target.y - world.player.y;
            const a = SimMath.hypot(ax, ay) || 1;
            for (const e of near) {
              if (e === target || e.dead) continue;
              const bx = e.x - world.player.x;
              const by = e.y - world.player.y;
              // Within 60° either side of the blow, as Frenzy's sweep (Sweep: 90°, harder).
              if ((ax * bx + ay * by) / (a * (SimMath.hypot(bx, by) || 1)) >= (mod === 'sweep' ? 0 : 0.5)) strike(world, e, damage * (mod === 'sweep' ? PASSION_SWEEP : PASSION_CLEAVE));
            }
          });
        }
        return true;
      },
    },
    // Charge, chained: up to 3 dashes, each ending in a burst of holy light; along his run while he runs, else from
    // monster to monster. D2 has no skill above Charge, so it takes the name of Herald of Zakarum, D2's unique Paladin
    // shield that raises his Combat Skills.
    holyCharge: {
      growth: (l) => evolvedScale('holyCharge', l),
      name: 'Herald of Zakarum',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      sound: 'charge',
      cooldown: () => 2.4,
      describe: () => `Charges 3 times along your path, dealing ${weaponBonus(lnShare(100, 25, 20))} weapon damage, with a holy burst at each stop.`,
      // Each of its charges strikes the monster it runs at on the dash and with the blow at its end; the holy burst at
      // each stop (heraldBurst, which never crits) and those in the way come on top.
      damage: (w, l) => ({ min: heraldHit(w, l), hits: 2 * HERALD_CHARGES, per: 'a blow', crits: true }),
      cast(world, l) {
        const f = field(world);
        if (f.dash) return false;
        // Crusade (HOR-2581): more charges, their blows weaker; Lance: each charge's blow harder on an elite or a boss,
        // and stunning; Trail: no bursts, blessed ground burning behind each dash.
        const mod = option(world, 'holyCharge');
        const reach = world.player.speed * 1.6;
        const course = chargeCourse(world, reach);
        if (!course) return false;
        const damage = heraldHit(world, l) * (mod === 'crusade' ? CRUSADE_BLOWS : 1);
        const burst = heraldBurst(world, l) * (mod === 'crusade' ? CRUSADE : mod === 'trail' ? 0 : 1);
        const charges = mod === 'crusade' ? CRUSADE_CHARGES : HERALD_CHARGES;
        const hit = new Set<Enemy>();
        // Standing, he charges out and back (HOR-1234): the last dash brings him where he stood, among the monsters
        // his hammers and auras work on. Cast as he stands, three charges at the nearest monsters left him where the
        // last one was, a few hundred pixels off, and the Hammerdin killed a fifth less holding it than not.
        const home = steering(world.player) ? null : { x: world.player.x, y: world.player.y };
        const hop = (w: World, dash: Dash, hops: number) => {
          // A boss isn't left behind: the next charge may go at it again.
          for (const e of dash.hit) if (!isBoss(e)) hit.add(e);
          const { x, y } = w.player;
          chargeBlow(w, damage, mod === 'lance', mod === 'lance' ? HERALD_LANCE : 1);
          spawnMissile(w, 'cast_undead', x, y);
          // heraldBurst is magic (HOR-1029).
          if (burst > 0) dealAs(w, 'magic', () => damageArea(w, x, y, 70, burst));
          if (hops <= 1) {
            const back = home && SimMath.hypot(home.x - x, home.y - y);
            if (home && back && back >= CHARGE_MIN && !steering(w.player)) {
              schedule(w, 0.12, () => !f.dash && startDash(w, f, { dx: (home.x - w.player.x) / back, dy: (home.y - w.player.y) / back, length: back }, damage, () => {}, l));
            }
            return;
          }
          const next = chargeCourse(w, reach, hit);
          if (next) schedule(w, 0.12, () => !f.dash && startDash(w, f, next, damage, (w2, d2) => hop(w2, d2, hops - 1), l));
        };
        startDash(world, f, course, damage, (w, dash) => hop(w, dash, charges), l);
        return true;
      },
    },
    // Holy Shield for good, and a holy blast on what's around him. D2 has no skill above Holy Shield, so it takes the
    // name of Exile, D2's runeword for a Paladin's shield that carries Defiance, its catalyst. Its blast threw them 60
    // back, which D2's Holy Shield never does: out of the reach of the hammers and auras he holds it beside (HOR-1155).
    exile: {
      name: 'Exile',
      element: 'magic',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      // Holy Shield's SC (skills.txt anim).
      sound: 'holyShield',
      cooldown: () => 4,
      describe: () =>
        `Holy Shield at its height lasts for good, with +${shieldBlock(SHIELD_LEVELS)}% Chance to Block. A holy blast deals 50 damage around you every 4s.`,
      // Its blast on each monster around him; its shield's smites at what it blocks (smiteBackHit, exileSmite) come on top.
      damage: (w, l) => ({ min: exileBlast(w, l), per: 'a monster in the blast' }),
      cast(world, l) {
        const f = field(world);
        f.shieldUntil = Infinity;
        f.exiled = true;
        f.block = shieldBlock(SHIELD_LEVELS);
        f.level = SHIELD_LEVELS;
        f.smite = exileSmite(l) * (world.synergy ?? 1);
        const { player } = world;
        // Echo (HOR-2581): it rings again, each weaker; Focused: closer, twice as often (its recharge), weaker; Retribution:
        // on blocks instead.
        const mod = option(world, 'exile');
        f.exileBlast = mod === 'retribution' ? exileBlast(world, l) : 0;
        if (mod !== 'retribution') {
          const blast = exileBlast(world, l) * (mod === 'echo' ? EXILE_ECHO : mod === 'focused' ? EXILE_FOCUSED_SHARE : 1);
          const reach = mod === 'focused' ? EXILE_FOCUSED : 150;
          for (const e of enemiesWithin(world, player.x, player.y, reach)) damageEnemy(world, e, blast);
          // Echo: it rings again a moment later.
          if (mod === 'echo') schedule(world, EXILE_ECHO_AGAIN, () => enemiesWithin(world, world.player.x, world.player.y, reach).forEach((e) => damageEnemy(world, e, blast)));
        }
        spawnMissile(world, 'cast_undead', player.x, player.y, { follow: player });
        return true;
      },
    },
    // Vengeance with Conviction, D2's Avenger (HOR-2288): its blow at each monster in reach, the toughest first, as
    // Zeal's blows go round. D2 has no skill above Vengeance, so it takes the name of Rusthandle, D2's unique Grand
    // Scepter that grants it. A boss alone takes the one blow Vengeance gave it.
    rusthandle: {
      growth: (l) => SHORT_SWORD_BLOW + RUST_BLOW * evolvedScale('rusthandle', l),
      name: 'Rusthandle',
      // Fire for gear's +elemental skills, as Vengeance; each part is dealt as its own element.
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      synergies: [...VENGEANCE_SYNERGIES],
      mode: 'A1',
      sound: 'vengeance',
      cooldown: () => 1,
      describe: () => `Strikes up to ${RUST_TARGETS} monsters in reach, the thickest packs first, with ${RUST_BLOW} fire, cold and lightning added, and half to those beside.`,
      // Its three parts on each monster struck, each at its element's attack power as it lands; the weapon's blows and
      // the bursts beside come on top, as Vengeance's.
      damage: (w, l) => {
        const shares = vengeanceShares(w);
        const parts = [vengeanceWeapon(w), ...VENGEANCE_ELEMENTS.map((element, i) => vengeancePart({ player: w.player }, rustBlow(w, l) * shares[i], element))];
        return { min: Math.min(...parts), max: Math.max(...parts), hits: parts.length * RUST_TARGETS, per: 'a blow or a burst of fire, cold or lightning' };
      },
      cast(world, l) {
        field(world);
        const near = inReach(world, REACH + 8);
        // Cascade (HOR-2581): each burst arcs on; Duel: all on the toughest, each less; Attuned: each the element least resisted.
        const mod = option(world, 'rusthandle');
        const first = mod === 'duel' ? toughest(near) : null;
        const duel = !!first && first.rank !== 'normal';
        const targets = duel ? [first, first] : packMarks(world, near, RUST_TARGETS);
        if (!targets.length) return false;
        const damage = rustBlow(world, l) * (duel ? RUST_DUEL : 1);
        const shares = vengeanceShares(world);
        const weapon = vengeanceWeapon(world) * (duel ? RUST_DUEL : 1);
        const gap = (CAST_TIME * castShare(world.player)) / targets.length;
        targets.forEach((t, i) => schedule(world, CAST_TIME * castShare(world.player) * 0.4 + i * gap * 0.5, () => avenge(world, t, damage, shares, weapon, mod, RUST_ATTUNED)));
        return true;
      },
    },
    // Smite with Fanaticism, D2's Smiter (HOR-2290): Smite's bash on the toughest, and a blessed shockwave through those
    // around it, stunned. No D2 item grants Smite; Alma Negra is D2's unique Paladin shield that raises every skill of
    // his, and Smite is his shield's bash. A boss alone takes Smite's bash and nothing more.
    almaNegra: {
      growth: (l) => smiteDamage(SMITE_LEVELS + l - 1),
      name: 'Alma Negra',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      mode: 'S1',
      sound: 'smite',
      cooldown: () => SMITE_TIME,
      describe: () => `Bashes the toughest monster in reach for ${ALMA_BLOW} damage, stunning and knocking it back. A shockwave stuns all around it for ${pct(ALMA_WAVE)}% of that.`,
      // The bash without Holy Shield (SHIELD_SMITE times this with it up); the shockwave on each around it comes on top.
      damage: (w, l) => ({ min: almaHit(w, l), per: 'a bash', crits: true }),
      cast(world, l) {
        const f = field(world);
        const target = toughest(inReach(world, REACH + 8));
        if (!target) return false;
        const shield = world.time <= f.shieldUntil ? SHIELD_SMITE : 1;
        const damage = almaHit(world, l, shield) * (option(world, 'almaNegra') === 'holyEdge' ? EDGE : 1);
        schedule(world, CAST_TIME * castShare(world.player) * 0.4, () => {
          if (target.dead) return;
          const { x, y } = target;
          strike(world, target, damage, 50);
          target.attackCooldown = Math.max(target.attackCooldown, STUN[target.rank]);
          // Wide Wave (HOR-2581): further, weaker; Fault Line: a line behind its mark instead, harder.
          const mod = option(world, 'almaNegra');
          const away = SimMath.atan2(y - world.player.y, x - world.player.x);
          const wave =
            mod === 'faultLine'
              ? alongLine(world, { x, y }, { x: x + SimMath.cos(away) * FAULT_LENGTH, y: y + SimMath.sin(away) * FAULT_LENGTH }, 20)
              : enemiesWithin(world, x, y, mod === 'wideWave' ? WIDE_WAVE_RADIUS : ALMA_RADIUS);
          const share = mod === 'wideWave' ? WIDE_WAVE : mod === 'faultLine' ? FAULT : ALMA_WAVE;
          for (const e of wave) {
            if (e === target || e.dead) continue;
            strike(world, e, damage * share, 30, { x, y });
            e.attackCooldown = Math.max(e.attackCooldown, STUN[e.rank]);
          }
          spawnMissile(world, 'cast_undead', x, y);
        });
        return true;
      },
    },
    // Sacrifice with Redemption, its D2 synergy (HOR-2291): its blow at the toughest sweeping through those beside it,
    // as Frenzy's sweep, at Sacrifice's price and held back as it is. D2 has no skill above Sacrifice, so it takes the
    // name of Bloodrise, D2's unique Morning Star that grants it. A boss alone takes Sacrifice's blow.
    bloodrise: {
      growth: (l) => sacrificeDamage(SACRIFICE_LEVELS + l - 1),
      name: 'Bloodrise',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      synergies: [...SACRIFICE_SYNERGIES],
      mode: 'A1',
      sound: 'sacrifice',
      // Maxed Sacrifice's recharge, so on one monster it deals no less (HOR-391).
      cooldown: sacrificeRecharge,
      describe: () =>
        `Strikes the toughest in reach with a heavy blow of ${weaponBonus(lnShare(180, 15, 20))} weapon damage, sweeping ${pct(BLOOD_SWEEP)}% through those beside it. Each blow costs ${pct(SACRIFICE_COST)}% of your life, none below ${pct(SACRIFICE_HOLD)}%.`,
      // Its sweep comes on top, as Passion's.
      damage: (w, l) => ({ min: bloodHit(w, l), per: 'a blow', crits: true }),
      cast(world, l) {
        field(world);
        // Whirl (HOR-2581): the sweep all round, weaker; Martyr: as Sacrifice's; Hemorrhage: wounds instead of the sweep.
        const mod = option(world, 'bloodrise');
        if (held(world, mod)) return false;
        const target = toughest(inReach(world, REACH + 8));
        if (!target) return false;
        const damage = bloodHit(world, l) * sacrificeShare(world, mod);
        schedule(world, CAST_TIME * castShare(world.player) * 0.4, () => {
          if (target.dead) return;
          strike(world, target, damage, 20);
          const ax = target.x - world.player.x;
          const ay = target.y - world.player.y;
          const a = SimMath.hypot(ax, ay) || 1;
          for (const e of inReach(world, REACH + 34)) {
            if (e === target || e.dead) continue;
            const bx = e.x - world.player.x;
            const by = e.y - world.player.y;
            // Within 60° either side of the blow, as Passion's and Frenzy's sweeps (Whirl: all round).
            if (mod !== 'whirl' && (ax * bx + ay * by) / (a * (SimMath.hypot(bx, by) || 1)) < 0.5) continue;
            if (mod === 'hemorrhage') wound(world, e, damage * HEMORRHAGE);
            else strike(world, e, damage * (mod === 'whirl' ? WHIRL : BLOOD_SWEEP));
          }
          sacrificeLife(world, target, mod === 'martyr' ? MARTYR_COST : SACRIFICE_COST);
        });
        return true;
      },
    },
  },

  // His auras: picked like passives, each one an always-on effect around him. Vitality, Faster Cast Rate, Faster
  // Run/Walk, Replenish Life and Telekinesis are shared.
  passives: {
    might: {
      name: 'Might',
      tree: 2,
      maxLevel: 5,
      describe: `Adds +${pct(mightDamage(1))}% physical damage (Zeal, Smite, Charge).`,
      at: (l) => `Adds +${pct(mightDamage(l))}% physical damage (Zeal, Smite, Charge).`,
      apply: (p, to, from) => {
        raise(p, 'might', to);
        p.mastery.physical += mightDamage(to) - mightDamage(from);
      },
    },
    holyFire: {
      name: 'Holy Fire',
      tree: 2,
      element: 'fire',
      maxLevel: 5,
      describe: 'Burns monsters around you every 2 seconds, and adds 6 times that to your attacks.',
      apply: (p, to) => raise(p, 'holyFire', to),
      damage: auraDamage('holyFire', 'fire', holyFireHit, AURA_PULSE, 'a monster around you'),
    },
    holyFreeze: {
      name: 'Holy Freeze',
      tree: 2,
      element: 'cold',
      maxLevel: 5,
      describe: 'Slows monsters around you by half and chills them, and adds 5 times its cold to attacks.',
      apply: (p, to) => raise(p, 'holyFreeze', to),
      damage: auraDamage('holyFreeze', 'cold', holyFreezeHit, AURA_PULSE, 'a monster around you'),
    },
    holyShock: {
      name: 'Holy Shock',
      tree: 2,
      element: 'lightning',
      maxLevel: 5,
      describe: 'Jolts monsters around you every 2 seconds, and adds 6 times that to your attacks.',
      apply: (p, to) => raise(p, 'holyShock', to),
      damage: auraDamage('holyShock', 'lightning', holyShockHit, AURA_PULSE, 'a monster around you'),
    },
    concentration: {
      name: 'Concentration',
      tree: 2,
      maxLevel: 5,
      describe: `+${pct(concentrationDamage(1))}% attack damage. Your hammers and Fist of the Heavens deal ${concentrationMore(1)}% more.`,
      at: (l) => `+${pct(concentrationDamage(l))}% attack damage. Your hammers and Fist of the Heavens deal ${concentrationMore(l)}% more.`,
      // His blows' +% damage here; Blessed Hammer's share it takes as it's thrown (hammerPower), and its 8% more a level
      // on his hammers and Fist of the Heavens (spellMore).
      apply: (p, to, from) => {
        raise(p, 'concentration', to);
        p.mastery.physical += concentrationDamage(to) - concentrationDamage(from);
      },
    },
    fanaticism: {
      name: 'Fanaticism',
      tree: 2,
      maxLevel: 5,
      describe: `Skills recharge ${pct(1 - 1 / fanaticism(1))}% faster and gain +${pct(fanaticDamage(1))}% physical damage.`,
      at: (l) => `Skills recharge ${pct(1 - 1 / fanaticism(l))}% faster and gain +${pct(fanaticDamage(l))}% physical damage.`,
      apply: (p, to, from) => {
        raise(p, 'fanaticism', to);
        p.castSpeed *= fanaticism(from) / fanaticism(to);
        p.mastery.physical += fanaticDamage(to) - fanaticDamage(from);
      },
    },
    conviction: {
      name: 'Conviction',
      tree: 2,
      maxLevel: 5,
      describe: `Monsters around you resist fire, cold and lightning ${convictionResist(1)}% less, +${convictionResist(2) - convictionResist(1)}% a level (a fifth of that if immune).`,
      at: (l) => `Monsters around you resist fire, cold and lightning ${convictionResist(l)}% less (a fifth of that if immune).`,
      apply: (p, to) => raise(p, 'conviction', to),
    },
    thorns: {
      name: 'Thorns',
      tree: 2,
      maxLevel: 5,
      describe: `Monsters that strike you in melee take back ${pct(thornsShare(1))}% of the blow, +${pct(thornsShare(2) - thornsShare(1))}% a level.`,
      at: (l) => `Monsters that strike you in melee take back ${pct(thornsShare(l))}% of the blow.`,
      apply: (p, to) => {
        raise(p, 'thorns', to);
        p.onMeleeHit = thorns;
      },
    },
    // D2's attack rating, here a surer blow: his swings and shield bashes crit more often.
    blessedAim: {
      name: 'Blessed Aim',
      tree: 2,
      maxLevel: 5,
      describe: `Gives Zeal, Smite, Charge and Sacrifice +${pct(blessedAim(1))}% chance of a critical strike (double damage).`,
      at: (l) => `Gives Zeal, Smite, Charge and Sacrifice +${pct(blessedAim(l))}% chance of a critical strike (double damage).`,
      apply: (p, to, from) => {
        raise(p, 'blessedAim', to);
        strikeStats(p).crit += blessedAim(to) - blessedAim(from);
      },
    },
    vigor: {
      name: 'Vigor',
      tree: 3,
      maxLevel: 5,
      describe: `Adds +${vigorOf(1)}% movement speed, up to +${VIGOR_MOST}%, and Charge reaches further.`,
      at: (l) => `Adds +${vigorOf(l)}% movement speed, up to +${VIGOR_MOST}%, and Charge reaches further.`,
      apply: (p, to, from) => {
        raise(p, 'vigor', to);
        // D2's velocitypercent, into his one speed pool beside FRW's (frw.ts, HOR-588).
        addVelocity(p, vigorOf(to) - vigorOf(from));
      },
    },
    defiance: {
      name: 'Defiance',
      tree: 3,
      maxLevel: 5,
      describe: "Adds Defense, so monsters' blows and arrows miss you more.",
      // D2's skill_armor_percent ln34 70 +10 at the D2 level (HOR-745), as Damage Reduced's points (HOR-747).
      apply: (p, to, from) => {
        raise(p, 'defiance', to);
        p.damageReduced = (p.damageReduced ?? 0) + asReduced(defiance(to) - defiance(from));
        p.defensePercent = (p.defensePercent ?? 0) + defianceDefense(to) - defianceDefense(from);
      },
    },
    prayer: {
      name: 'Prayer',
      tree: 3,
      maxLevel: 5,
      describe: `Heals you ${prayerRegen(1)} life a second, up to ${prayerRegen(5)}.`,
      at: (l) => `Heals you ${prayerRegen(l)} life a second, up to ${prayerRegen(5)}.`,
      apply: (p, to, from) => {
        raise(p, 'prayer', to);
        p.regen += prayerRegen(to) - prayerRegen(from);
      },
    },
    resistFire: {
      name: 'Resist Fire',
      tree: 3,
      maxLevel: 5,
      describe: `Adds +${resistOf(1)}% fire resistance, and +${maxResistOf(1)}% to its maximum (75%) a level learned.`,
      at: (l) => `Adds +${resistOf(l)}% fire resistance, and +${maxResistOf(1)}% to its maximum (75%) a level learned.`,
      apply: (p, to, from) => resistAura(p, 'fire', 'resistFire', to, from),
      refresh: (p, _, own) => resistMax(p, 'fire', 'resistFire', own),
    },
    resistCold: {
      name: 'Resist Cold',
      tree: 3,
      maxLevel: 5,
      describe: `Adds +${resistOf(1)}% cold resistance, and +${maxResistOf(1)}% to its maximum (75%) a level learned. Chill wears off ${pct(COLD_RECOVERY)}% faster.`,
      at: (l) => `Adds +${resistOf(l)}% cold resistance, and +${maxResistOf(1)}% to its maximum (75%) a level learned. Chill wears off ${pct(COLD_RECOVERY * l)}% faster.`,
      apply: (p, to, from) => resistAura(p, 'cold', 'resistCold', to, from),
      refresh: (p, _, own) => resistMax(p, 'cold', 'resistCold', own),
    },
    resistLightning: {
      name: 'Resist Lightning',
      tree: 3,
      maxLevel: 5,
      describe: `Adds +${resistOf(1)}% lightning resistance, and +${maxResistOf(1)}% to its maximum (75%) a level learned.`,
      at: (l) => `Adds +${resistOf(l)}% lightning resistance, and +${maxResistOf(1)}% to its maximum (75%) a level learned.`,
      apply: (p, to, from) => resistAura(p, 'lightning', 'resistLightning', to, from),
      refresh: (p, _, own) => resistMax(p, 'lightning', 'resistLightning', own),
    },
    salvation: {
      name: 'Salvation',
      tree: 3,
      maxLevel: 5,
      describe: `Adds +${salvationOf(1)}% fire, cold and lightning resistance, and chill wears off ${pct(SALVATION_RECOVERY)}% faster.`,
      at: (l) => `Adds +${salvationOf(l)}% fire, cold and lightning resistance, and chill wears off ${pct(SALVATION_RECOVERY * l)}% faster.`,
      apply: (p, to, from) => resist(p, ['fire', 'cold', 'lightning'], raise(p, 'salvation', to), from, salvationOf),
    },
    cleansing: {
      name: 'Cleansing',
      tree: 3,
      maxLevel: 5,
      describe: `Poison and chill wear off ${pct(CLEANSING)}% faster on you.`,
      at: (l) => `Poison and chill wear off ${pct(CLEANSING * l)}% faster on you.`,
      apply: (p, to) => raise(p, 'cleansing', to),
    },
    meditation: {
      name: 'Meditation',
      tree: 3,
      maxLevel: 5,
      describe: `Adds +${MEDITATION_REGEN(1)}% mana regeneration as Faster Cast Rate, so skills recharge ${meditationHaste(1)}% faster.`,
      at: (l) => `Adds +${MEDITATION_REGEN(l)}% mana regeneration as Faster Cast Rate, so skills recharge ${meditationHaste(l)}% faster.`,
      // What it adds for him as he is (HOR-3412): beside Fanaticism and gear's, nothing once he's at his cap.
      card: (to, from, p) => fcrCard(`Adds +${MEDITATION_REGEN(to)}% mana regeneration as Faster Cast Rate`, fcrGain(p, meditationFcr(to) - meditationFcr(from))),
      apply: (p, to, from) => {
        raise(p, 'meditation', to);
        addFcr(p, meditationFcr(to) - meditationFcr(from));
      },
    },
    redemption: {
      name: 'Redemption',
      tree: 3,
      maxLevel: 5,
      describe: `Monsters slain near you heal you ${REDEMPTION_HEAL} life ${pct(REDEMPTION_CHANCE)}% of the time, +${pct(REDEMPTION_CHANCE)}% a level.`,
      at: (l) => `Monsters slain near you heal you ${REDEMPTION_HEAL} life ${pct(REDEMPTION_CHANCE * l)}% of the time.`,
      apply: (p, to) => raise(p, 'redemption', to),
    },
    // D2's Sanctuary (level 24, after Thorns and Holy Freeze): blessed ground that hurts and throws out what steps on it.
    sanctuary: {
      name: 'Sanctuary',
      tree: 2,
      element: 'magic',
      maxLevel: 5,
      describe: `Hurts the undead near you for ${sanctuaryDamage(1)} damage twice a second, +${sanctuaryDamage(2) - sanctuaryDamage(1)} a level, and knocks them back.`,
      at: (l) => `Hurts the undead near you for ${sanctuaryDamage(l)} damage twice a second, and knocks them back.`,
      apply: (p, to) => raise(p, 'sanctuary', to),
      damage: auraDamage('sanctuary', 'magic', sanctuaryHit, SANCTUARY_EVERY, 'an undead monster in it'),
    },
  },

  // Conversion's monsters run out and fight here, and Redemption and his aura options count the slain, after everything
  // of his that can kill (countSlain watches for what his mercenary and gear's skills slay after it).
  // His field (the auras' overlays and pulses) from the run's first frame, as a run starts with no skill to start it
  // (HOR-420): his first pick can be Might or Prayer.
  update(world, dt) {
    const f = field(world);
    keepConverted(world, f);
    updateMinions(world, dt);
    redeem(world, f);
    countSlain(world, f);
  },
});
