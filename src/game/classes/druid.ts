// The Druid: elemental storms, summoned beasts and spirits, and the wereforms. Shaped like classes/barbarian.ts and
// classes/necromancer.ts (docs/reference/adding-a-class.md).
//
// His three D2 trees, auto-cast:
//  - Elemental: Firestorm sends D2's firestormmaker out in three trails of ground fire, Fissure (skills.txt Eruption)
//    splits the ground under a pack, Arctic Blast breathes a fan of cold and Twister sends out stunning whirlwinds.
//    Evolutions follow D2's prerequisites and synergies: Firestorm → Molten Boulder (a rolling boulder that leaves fire
//    behind), Fissure → Volcano → Armageddon (a rain of burning rocks around him while it lasts), Twister → Tornado →
//    Hurricane (a storm around him that freezes what it reaches). The boulder's, the volcano's and Armageddon's blows
//    add D2's physical part to their fire (BOULDER_PHYSICAL, HOR-2842), so a fire immune takes that.
//  - Summoning: Raven and Poison Creeper (skills.txt Plague Poppy) raise his classes.json summons through minions.ts.
//    Raven → Summon Spirit Wolf → Summon Dire Wolf (Summon Fenris) → Summon Grizzly is D2's own prerequisite chain; each
//    step raises the new beast and keeps the whole pack from before, as D2 lets him keep them all. The wolves' bites
//    sweep and the Grizzly's swipe splashes, as his wereforms' blows do (ours, HOR-2273: D2's stop at one). The spirits are
//    D2's totems, following him with an aura-like boon: Oak Sage (more life, regeneration) → Heart of Wolverine (more
//    damage for him and the pack) → Spirit of Barbs (monsters that strike him are hurt). Each spirit keeps the boons of
//    the one before (ours; D2's druid has one at a time). Poison Creeper → Carrion Vine (skills.txt Cycle of Life) →
//    Solar Creeper (Vines) is D2's vine chain: the evolved vines creep to the fresh corpses near him and eat them, the
//    Carrion Vine healing him, the Solar Creeper making his skills recharge faster (ours: D2's gives mana, which he
//    doesn't have). Each keeps the vine before it and two creepers. His update() keeps the corpses, as the
//    Necromancer's does.
//  - Shape Shifting: Werewolf and Werebear (skills.txt Wearwolf, Wearbear) are his forms: the hero is drawn from the
//    form's composite sheets (HeroView.form) with D2's druidmorph overlay as he turns and turns back. Each skill is
//    the form's claws, every swing a strike (strikes.ts) with the form's A1/A2; Fury (the werewolf's)
//    and Maul → Shock Wave (the werebear's) are their evolutions. Ours, for an auto-cast game (HOR-3151, the owner:
//    "d2 rules dont apply here"): his forms gate nothing. Every skill he holds fires on its own timer, his spells and
//    summons and each form's blows alike, where in D2 a shifted Druid casts no spells and has one form at a time. He
//    holds the bonuses of every form he holds at once (the werewolf's life, Defense, Attack Rating and Feral Rage's run,
//    the werebear's life and Defense, Lycanthropy's life on them), and a form is only how he's drawn: the one whose blow
//    came last, held FORM_HOLD before the other takes it. A form strikes only what's in reach where he stands, never
//    bounding at a monster against the way the player steers him (HOR-136).
//  - Passives: Lycanthropy (skills.txt Shape Shifting), Feral Rage, Rabies, Hunger, Fire Claws and Cyclone Armor are
//    his D2 skills used as passives (as the Necromancer's Bone Wall is): Rabies poisons his wereforms' blows, and a
//    bitten monster passes the poison to those near it while it lives and carries it (plague); Hunger's blows heal him
//    (Feral Rage's life drink, moved there and for both forms). D2's druid has no summoning passive, so his summons' two are his D2 pelts, Ravenlore
//    (+7 Raven in D2: his beasts' life and damage) and Spirit Keeper (his spirits' and vines' boons), as the shared
//    passives are D2 items (HOR-153).
//  - Synergies are D2 1.14's own (HOR-133, as the Sorceress's in HOR-121): skills.txt EDmgSymPerCalc and, for his
//    physical ones (the winds, Shock Wave, Volcano's from Molten Boulder), DmgSymPerCalc, at their par8 or par7; every
//    source in his kit, Cyclone Armor's passive levels too. Those that aren't damage stay out: Armageddon's length
//    from Fissure, Hurricane's from Cyclone Armor. Rabies, Fire Claws and Cyclone Armor take synergies in D2 (from
//    Poison Creeper, the fire skills, the winds' absorb), but they're passives here, so those have no skill to go on.
//  - Numbers are tuned for a survivors pace, not taken from skills.txt, but for the wereforms' (HOR-206, "D2's
//    wereforms" below: their life, length, swing speed, Attack Rating and blows stand to one another as D2's do) and
//    for the Raven, the wolves, the Grizzly and the spirits (HOR-212, "D2's summons and spirits" below: D2's own counts,
//    life, blows, attacks and auras, at this game's monster scale).
import { sumState } from '../checksum.ts';
import { classManifestIn, missileLook, summonLook } from './art.ts';
import { lockstepTimed } from '../timings.ts';
import { SimMath } from '../simMath.ts';
import { cosmeticRandom } from '../cosmeticRandom.ts';
import { simRandom } from '../simRandom.ts';
import { asReduced } from '../defense.ts';
import { castShare } from '../fcr.ts';
import { Sprite } from 'pixi.js';
import { play } from '../audio.ts';
import { isPoisoned, poison, POISON_TINT, updateAfflictions } from '../afflictions.ts';
import { DAMAGE_PER_D2, LIFE_PER_HP } from '../bestiary.ts';
import { attackPower, damageArea, damageEnemy, dealAs, enemiesWithin, nearestEnemies, power, pull, shove, spellPower, type Caster } from '../combat.ts';
import { effectAlpha, flash, fresh, schedule, spawnMissile, spawnZone, ZONE_TICK } from '../effects.ts';
import { fireClawsAdds, itemLevelAt } from '../items.ts';
import { LIFE_SCALE, lendLife } from '../life.ts';
import { killMinion, minionsOf, refreshMinion, retireStale, spawnMinion, updateMinions, type Minion, type MinionDef } from '../minions.ts';
import { useHeroWolverine, useSpiritThorns, useSummonWolverine } from '../summonAuras.ts';
import { castOption, MOD_SOURCES } from '../skillMods.ts';
import { missileDirection, missileFrame, type MissileAnim } from '../missiles.ts';
import { animFrame, d2Direction, type Anim, type AnimSet } from '../sprites.ts';
import { fire, spellStrike, strike, strikeArea, strikeStats } from '../strikes.ts';
import type { Blow, Corpse, Element, Enemy, EnemyRank, Player, Projectile, World } from '../types.ts';
import { addVelocity } from '../frw.ts';
import { cardShare, d2SkillLevel, lnShare, weaponBonus, weaponHit } from '../weaponRecipe.ts';
import { castingFromCharge, castingFromGear, D2_LEVELS, d2Level, gearD2Level, isGearCast } from '../gearHooks.ts';
import { casterPace, d2Average, d2LevelScale } from './d2Damage.ts';
import { compositeLook, type HeroLook } from './gear.ts';
import { setAbsorb } from '../absorbs.ts';
import { agree, angleTo, AROUND, decay, defineClass, dmShare, evolvedBoost, evolvedScale, linear, ln, plural, SYNERGY_SCALE, TARGET_RANGE, toughestOf, upTo, type PlayerMode } from './kit.ts';
import { lureAt, lureReach } from './lure.ts';
import { RidingOverlay } from './upkeep.ts';
import { keepPlainOffHero } from '../offHero.ts';
import { summonOpacity } from '../unitFade.ts';

const CAST_TIME = 0.45;

// ——— Wereforms ———

/**
 * Seconds he's drawn as one form before the other's blow turns him into it: holding both, his werewolf's and his
 * werebear's blows come every second or so, and the look would flip as often.
 */
const FORM_HOLD = 2;
/** How far his claws reach past his body and the monster's. */
const REACH = 44;
/** A blow sweeps through the monsters beside its target for this share of it. */
export const CLEAVE = 0.6;

// ——— D2's wereforms (HOR-206) ———
// D2 1.14's skills.txt and animdata.d2, at the D2 level a level here is worth (gearHooks.ts d2Level: his skills' 8
// levels and his passives' 5 over D2's 20 points; an evolution is counted as 20):
//  - A form lasts its state's auralencalc, 1000 frames (40 s), and Lycanthropy's ln12 more (1000 frames, +500 a level
//    past the first). Here a form never runs out (HOR-3151): it's his look, and Lycanthropy gives its life alone.
//  - Life: the werewolf +25% (Param2), the werebear +75% (Param5), and Lycanthropy +20%, +5% a level (ln34) on
//    either. Here they were +20%, +45% and +6% a level.
//  - The werewolf deals no more damage than his weapon's blow (wolfDamage, the yardstick); the werebear adds +55%,
//    +8% a level (damagepercent ln12): 1.71 blows at level 1, 3.07 at 8, where here it was 1.79 and 1.53. The
//    werewolf adds Attack Rating, +50%, +15% a level (toht), which is critical strike chance here as gear's is
//    (items.ts CRIT_PER_ATTACK_RATING, Blessed Aim's 75% for 6%).
//  - Their swings take D2's frames at 25 a second. Since 1.10 a form's animation (40A1HTH 13 frames, TGA1HTH 12) is
//    sped so a swing takes what his own does with his club (DZA11HS, 19 frames); the werewolf adds attack speed
//    (dm34, 10-80%) on top: 14 frames at level 1, 11 at 8, and the werebear 19. Here the werewolf swung every 0.45 s
//    whatever its level, faster with Feral Rage (D2's gives run speed and life steal, no attack speed), and the
//    werebear every 0.8 s.
//  - Fury: 5 blows (its sequence, rolling back to the start each blow, A1's action frame being its 7th of 13), each
//    +100%, +17% a level (ln34), with Attack Rating +50%, +7% a level: 5.23 maxed blows at 20 points, where it was 1.05.
//  - Maul: each blow is a charge of +20% (Param3) for 20 s (Param4), up to lvl/2+3 of them (calc2: 13), on the
//    werebear's own bonus; Attack Rating +20%, +10% a level. Here +15% of the blow a stack, up to 5, for 3 s.
//  - Shock Wave isn't a weapon blow: physical damage of its own (MinDam/MaxDam 10-20, +3-7 a level, HitShift 8), 99-109
//    at 20 points, against Tornado's 273-295. It deals Tornado's whirlwind here times that: 31, where it dealt 320.
// Their blows are weapon blows (SrcDam 128) and take his Attack Damage (combat.ts attackPower), as the Barbarian's
// swings and the Assassin's claws do; here they took plain `power`.
/** His base skills' and passives' maxLevel here, which d2Level counts D2's 20 points over. */
const SKILL_LEVELS = 8;
const PASSIVE_LEVELS = 5;
/** D2's game frames a second. */
const D2_FPS = 25;
/**
 * A skill's D2 points, past its 8 as gear's +skills take it (HOR-390): D2's +skills count past 20, so a Raven or a
 * wereform at 8 + 3 is D2's at 28 (more pecks, a quicker swing, a harder blow). The life his skills lend counts a level
 * past 8 as D2's one (lifeLevel, HOR-5832).
 */
const formLevel = (l: number) => d2Level(l, SKILL_LEVELS);
/** A passive's D2 points: past its 5 too, as gear's +skills take it (HOR-386). */
const passiveLevel = (l: number) => d2Level(l, PASSIVE_LEVELS);
/**
 * A skill's D2 points for the life it lends (HOR-5832): its tree's levels over D2's 20 points, and each level past them
 * one point more, as D2's +1 to a skill is one level. formLevel and passiveLevel count a level past the tree's 2.5 and 4
 * D2 points, and his Lycanthropy, Oak Sage and forms, all a share of op 11's life with gear's +Life in it, stacked to
 * about 8 times his life at +10 skills.
 */
const lifeLevel = (l: number, max: number) => (l <= max ? d2Level(l, max) : D2_LEVELS + l - max);
/** A D2 skill's percentage bonus at D2 level `d2` (skills.txt ln: Param, plus the next a level past the first). */
const d2Percent = (base: number, perLevel: number, d2: number) => (base + perLevel * (d2 - 1)) / 100;
/** D2's diminishing calc (dm12, dm34, dm56): from `min` toward `max` as the level rises, never reaching it. */
export const d2Diminishing = (min: number, max: number, level: number) => min + Math.floor(((max - min) * Math.floor((110 * level) / (level + 6))) / 100);
/** Frames a swing of his own takes with his club (animdata DZA11HS), the werewolf's (40A1HTH) and the werebear's (TGA1HTH). */
const HUMAN_FRAMES = 19;
const WOLF_FRAMES = 13;
const BEAR_FRAMES = 12;
/** The 7th of the werewolf's 13 frames lands the blow (animdata's event): Fury rolls back to the start from there. */
const WOLF_ACTION = 7;
/**
 * Frames a form's swing takes with `ias` attack speed (D2 1.10+): its animation sped so a swing takes his own with his
 * weapon, then the usual frames-per-attack, ceil(256 frames / rate) - 1.
 */
export function formFrames(frames: number, ias: number) {
  const rate = Math.floor((256 * frames) / HUMAN_FRAMES);
  return Math.ceil((256 * frames) / Math.floor((rate * (100 + ias)) / 100)) - 1;
}
/** Werewolf's attack speed at its level (skills.txt attackrate dm34, 10 to 80%). */
export const wolfSpeed = (l: number) => d2Diminishing(10, 80, formLevel(l));
/** Seconds a werewolf's swing takes at Werewolf's level `l`. */
export const wolfSwing = (l: number) => formFrames(WOLF_FRAMES, wolfSpeed(l)) / D2_FPS;
/** The werebear adds no attack speed: his own swing's 19 frames. */
export const BEAR_SWING = formFrames(BEAR_FRAMES, 0) / D2_FPS;
/** The werewolf's blow: a plain weapon blow, the yardstick of the others. */
export const wolfDamage = linear(28, 12);
/** The werebear's blow: the werewolf's, +55% and +8% a level. */
export const bearDamage = (l: number) => Math.round(wolfDamage(l) * (1 + d2Percent(55, 8, formLevel(l))));
/** A maxed Werewolf's blow: the evolutions' yardstick. */
const MAXED_BLOW = wolfDamage(SKILL_LEVELS);
// Fury: 5 blows, each at the next monster in reach.
const FURY_BLOWS = 5;
/** Fury's reach past both bodies: the claws' and a little more. */
const FURY_REACH = REACH + 10;
export const FURY_DAMAGE = Math.round(MAXED_BLOW * (1 + d2Percent(100, 17, 20)));
/**
 * What a Fury blow deals past D2's Enhanced Damage at 20 points (HOR-4195): the Fury Druid's damage over the Terror
 * tiers' monster life trailed the Shock Wave Druid's (0.76 of it on the 28 Oct boards), as Shock Wave's stomp carries
 * every blow to a crowd and Crushing Blow's share of their life with it.
 */
export const FURY_PACE = 1.5;
/** A Fury blow's damage before his Attack Damage: D2's at 20 points times its pace. */
export const FURY_BLOW = Math.round(FURY_DAMAGE * FURY_PACE);
/** Fury's 5 blows: four up to the action frame and back, the last played out, at a maxed werewolf's speed. */
export const FURY_TIME = (FURY_BLOWS - 1) * Math.ceil((formFrames(WOLF_FRAMES, wolfSpeed(SKILL_LEVELS)) * WOLF_ACTION) / WOLF_FRAMES) / D2_FPS + wolfSwing(SKILL_LEVELS);
// Maul: a maxed werebear's blow, and each blow a charge more, lasting MAUL_TIME, up to MAUL_MAX; full charges stun.
export const MAUL_DAMAGE = bearDamage(SKILL_LEVELS);
export const MAUL_CHARGE = Math.round(MAXED_BLOW * d2Percent(20, 0, 20));
export const MAUL_MAX = Math.floor(20 / 2) + 3;
const MAUL_TIME = 500 / D2_FPS;
/**
 * An item's Maul at D2 level `d2` (HOR-5884: Islestrike's +1 on a Druid without it), as D2's: its charges up to
 * skills.txt calc2 (level / 2 + 3: 3 at 1, MAUL_MAX's 13 at 20), each its 20% at every level as ours, and from the first
 * charge on each blow stuns for dm56 at the charges it lands with (10 → 100 frames: 0.92 s at 1, 1.7 s at 3; D2MOO
 * SKILLS_SrvDo120_FeralRage_Maul sets the maul state's stats at its charges), where ours stuns at full charges alone.
 */
export const gearMaul = (d2: number) => ({ charges: Math.floor(Math.max(1, d2) / 2) + 3, stun: (charges: number) => (charges > 0 ? d2Diminishing(10, 100, charges) / D2_FPS : 0) });
/** The werebear's blows splash this far around their target. */
export const BEAR_SPLASH = 70;
/** Tornado's whirlwind here (its evolution's level 1), which Hurricane's gust stands to as D2's do. */
const TORNADO_DAMAGE = 85;
const D2_TORNADO = d2Average(25, [8, 14, 20, 24, 28], 35, [8, 15, 21, 25, 29], 8);
/** Hurricane's EMin/EMax (cold, HitShift 8): 202-227 at 20 points, 0.76 of Tornado's 273-295. */
const D2_HURRICANE = d2Average(25, [7, 10, 12, 14, 16], 50, [7, 10, 12, 14, 16], 8);
/**
 * A gust of Hurricane: Tornado's whirlwind here times D2's Hurricane against it at 20 points (HOR-391), and
 * STORM_BOOST (HOR-2965: the wind Druid killed 0.7 of the median build's horde in Hell and Terror). Every
 * HURRICANE_TICK, on everything in the storm: what Tornado's three a cast deal one monster, and to all round him.
 */
const STORM_BOOST = 1.3;
export const HURRICANE_GUST = Math.round((STORM_BOOST * TORNADO_DAMAGE * D2_HURRICANE(20)) / D2_TORNADO(20));
// Shock Wave: every SHOCK_EVERY-th swing a stomp as well, carrying its Maul blow (shockWave()).
const SHOCK_EVERY = 3;
const SHOCK_RADIUS = 190;
const SHOCK_STUN = 1.5;
/** Lycanthropy's life on either form (ln34: +20%, +5% a level). */
export const lycanLife = (lycan: number) => (lycan > 0 ? d2Percent(20, 5, lifeLevel(lycan, PASSIVE_LEVELS)) : 0);
/** Attack Rating as critical strike chance, as gear's (items.ts: 75% for 6%). */
const CRIT_PER_ATTACK_RATING = 0.06 / 75;
/** Feral Rage's charges (calc2: lvl/2+3) and the run speed they give the werewolf (velocitypercent dm34, 10-70%). */
export const feralSpeed = (feral: number) => (feral > 0 ? d2Diminishing(10, 70, Math.floor(passiveLevel(feral) / 2) + 3) / 100 : 0);

export type FormKind = 'wolf' | 'bear';

interface FormLook {
  unit: string;
  into: string;
  undo: string;
  /** Damage taken and the share of life it adds. */
  guard: number;
  life: number;
}

const FORMS: Record<FormKind, FormLook> = {
  wolf: { unit: 'werewolf', into: 'wolf_into', undo: 'wolf_undo', guard: 0.9, life: 0.25 },
  bear: { unit: 'werebear', into: 'bear_into', undo: 'bear_undo', guard: 0.75, life: 0.75 },
};

// ——— Elemental ———

const firestormLength = linear(200, 15);
// Firestorm and Arctic Blast ×1.5 and ×1.3, Fissure ×1.5 (HOR-2965): the elemental Druid's skills stood at 0.5, 0.8 and 0.2
// of the median skill on the ladder, their bosses at a third to a half; they were 4 +1.6, 9 +3.5 and 16 +6.
const firestormTick = linear(6, 2.4);
const FIRESTORM_TRAILS = 3;
const FIRESTORM_SPEED = 320;
const FIRESTORM_GAP = 26;
const FLAME_LIFE = 1.2;
const arcticDamage = linear(12, 4.5);
const ARCTIC_SHARDS = 5;
const ARCTIC_CHILL = 1.5;
const eruptionDamage = linear(24, 9);
const eruptionRadius = linear(80, 6);
const ERUPTION_TIME = 1.6;
const ERUPTION_EVERY = 0.09;
const twisterCount = (l: number) => 2 + Math.floor(l / 3);
const twisterDamage = linear(14, 5);
const TWISTER_STUN = 0.5;
const VOLCANO_TIME = 5.5;
// A volcano throws its first rock this long after it rises, then one every VOLCANO_ROCK; its core burns every VOLCANO_BURN.
const VOLCANO_FIRST = 0.3;
const VOLCANO_ROCK = 0.2;
const VOLCANO_BURN = 0.5;
const MAX_VOLCANOES = 2;
const ARMAGEDDON_TIME = 10;
/** Armageddon drops a rock this often. */
const ARMAGEDDON_ROCK = 0.13;
const HURRICANE_TIME = 10;
/** Hurricane strikes everything in it this often (HOR-391: it was every 0.4 s, for 45, 0.55 of Tornado's). */
const HURRICANE_TICK = 0.3;
const HURRICANE_RADIUS = 160;

/**
 * Spirit of Barbs on one of her summons (or her Decoy) struck in melee for `taken` (HOR-6270): D2 1.14's Barbs Aura
 * reaches allied monsters (skills.txt aurafilter 65795), so the monster whose blow landed takes the aura's share back,
 * as from a blow on her (barbs): her own Barbs or her gear's, the stronger, in the same points. Thorn Nova keeps them
 * for its nova; Bramble's spread is hers alone, so a summon's go to the striker.
 */
function summonBarbs(w: World, by: Enemy, taken: number) {
  const f = fields.get(w);
  if (!f || taken <= 0) return;
  const own = f.spirit?.kind === 'spiritOfBarbs' && !f.spirit.gear ? ownSpiritBoon(w, f.spirit, true).thorns : 0;
  const worn = gearSpiritsOf(f).find(([kind]) => kind === 'spiritOfBarbs');
  const fromGear = worn ? gearSpiritBoon('spiritOfBarbs', worn[1]).thorns : 0;
  const thorns = Math.max(own, fromGear);
  if (thorns <= 0) return;
  const back = (taken / DAMAGE_PER_D2) * thorns * LIFE_PER_HP;
  // His own wins a tie, as on him (barbs).
  if (fromGear <= own && option(w, 'spiritOfBarbs') === 'thornNova') {
    f.thorns.store += back;
    return;
  }
  dealAs(w, 'physical', () => strike(w, by, back));
}
useSpiritThorns(summonBarbs);

// ——— Summons ———

const creeperCap = (l: number) => 1 + Math.floor(l / 4);
const CREEPER_POISON_TIME = 4;
/**
 * Ravens of the evolved packs are as a level-8 Raven's, and grow with gear's +skills as a Raven would (packRavens,
 * HOR-390); the creepers beside the vines as a level-8 Poison Creeper's.
 */
const PACK_RAVEN_LEVEL = 8;
const PACK_CREEPER_LEVEL = 8;
const PACK_CREEPERS = 2;
// Carrion Vine and Solar Creeper: they go for corpses this close to him, creep this fast, and take this long to eat.
const VINE_REACH = 280;
const VINE_SPEED = 150;
const VINE_BITE = 18;
const VINE_EAT = 0.6;
/** Monsters just slain lie this long (effects.ts plays the death, lingers and fades), as necromancer.ts counts them. */
const CORPSE_LIFE = 3;
// A corpse the Carrion Vine eats heals him this much plus this share of his maximum life.
const CARRION_HEAL = 4;
const CARRION_HEAL_SHARE = 0.04;
// Each corpse the Solar Creeper eats makes his skills recharge this much faster for SOLAR_TIME, up to SOLAR_STACKS.
const SOLAR_HASTE = 0.06;
const SOLAR_STACKS = 5;
const SOLAR_TIME = 5;
/** However boosted, his skills never recharge more than this much faster from the Solar Creeper. */
const SOLAR_MAX = 0.5;
const BARBS_REACH = 40;

// ——— D2's summons and spirits (HOR-212) ———
// D2 1.14's skills.txt and monstats.txt, at the D2 level a level here is worth (d2Level; an evolution is 20 points, and
// a pack stands as a D2 Druid's with every skill of the chain so far at 20, the later ones at none). A summon is a D2
// monster: its life is its monstats percentage of monlvl.txt's at its level, LIFE_PER_HP times D2's as the horde's
// (bestiary.ts), and its blows are its skill's damage columns (monstats SkillDamage) in D2's points against that life,
// as Thorns and Open Wounds are (strikes.ts).
//  - Level: D2's summons stand at his character level (calc2 ulvl; the Raven's ulvl - 2 + its level). Here too: his own
//    level, as he levels by D2's experience penalty with no lead (HOR-450, experience.ts killExperience), and never
//    under the monsters' (items.ts itemLevelAt).
//  - Raven (druidhawk): min(lvl, 5) ravens (petmax), 2-4 damage +1 a level, 12 attacks each +1 a level (ln56), and then
//    it's gone; 20-32% life. Here: 1 + l/2 ravens, 9 damage +4 a level, for 14 + l seconds each, 30 life +10 a level.
//  - Summon Spirit Wolf: min(lvl, 5) wolves, 2-6 damage (+1/2/4/5/8 a level), 60-82% life; Summon Dire Wolf (Summon
//    Fenris) min(lvl, 3), 7-12 (+2/3/6/8-9/11-13), 98-130%; Summon Grizzly one, 30-60 (+10/15/20/26/30), 550-750%.
//    Dire Wolf gives all three +50% life, +25% a level (its ln12: the wolves' calc1, the Grizzly's), and Grizzly gives
//    all three +25% damage, +10% a level (its ln12: damagepercent). At 20 points: spirit wolves 43 a bite, dire wolves
//    72, the Grizzly 315 x 3.15 = 992; and D2 keeps them all. Here the spirit wolves bit for 28 with 160 life, the dire
//    wolves 60 with 340 and the Grizzly 160 with 1200 (splashing half around its target), and each step dismissed some
//    of the pack before.
//  - Their attacks: each A1 at its animdata.d2 rate (the raven's 23 frames at 240, a wolf's 13 at 176, the Grizzly's 13
//    at 256), then D2's aidel of 15 frames, as the horde's (enemies.ts ATTACK_REST). Here 0.6-1.2 s, squeezing the A1.
//  - Oak Sage: +30% maximum life, +5% a level (Oak Sage Aura ln34), and no regeneration (here +12% +3% a level and 1
//    life a second +0.5). Heart of Wolverine: +20% damage, +7% a level, and +25% Attack Rating, +7% (Wolverine Aura ln56
//    and ln34), for physical attacks: his blows (Enhanced Damage in their pool, HOR-2253) and his summons' (added to
//    Grizzly's damagepercent on the pack, the same stat, HOR-2253), not his spells (here +25% to all his damage). Spirit of Barbs: thorns of 50%, +10% a level (Barbs Aura ln34; here 1.5
//    times the blow).

/** The frames a D2 monster waits after its attack (monstats aidel: 15 for all four). */
const AIDEL = 15;
/** Seconds an attack of a D2 summon takes: its A1 (`frames` at animdata's `speed` in 256ths), then aidel. */
const petAttack = (frames: number, speed: number) => ((frames * 256) / speed + AIDEL) / D2_FPS;
export const RAVEN_ATTACK = petAttack(23, 240);
export const WOLF_ATTACK = petAttack(13, 176);
export const GRIZZLY_ATTACK = petAttack(13, 256);
/** monlvl.txt's L-HP (LoD, Normal) at monster levels 0-99: a monster's life is its monstats percentage of it. */
const MONLVL_HP = [
  1, 7, 9, 12, 15, 17, 20, 23, 27, 31, 35, 36, 40, 44, 48, 52, 56, 60, 64, 68, 73, 78, 84, 89, 94, 100, 106, 113, 120, 126,
  134, 142, 150, 158, 166, 174, 182, 190, 198, 206, 215, 225, 234, 243, 253, 262, 271, 281, 290, 299, 310, 321, 331, 342,
  352, 363, 374, 384, 395, 406, 418, 430, 442, 454, 466, 477, 489, 501, 513, 525, 539, 552, 565, 579, 592, 605, 618, 632,
  645, 658, 673, 688, 702, 717, 732, 746, 761, 775, 790, 805, 821, 837, 853, 868, 884, 900, 916, 932, 948, 964,
];
/** His summons' D2 level: his character level, never under the monsters' around him. */
export const petLevel = (world: World) => Math.max(1, itemLevelAt(world.time / 60), world.player.level);
/** A summon's life here: its monstats life (the average of minHP and maxHP, in percent) at monster level `level`. */
export const petLife = (percent: number, level: number) => (percent / 100) * MONLVL_HP[Math.min(Math.max(Math.round(level), 0), 99)] * LIFE_PER_HP;
/** D2's damage a blow, in this game's monster life. */
const petDamage = (d2: number) => d2 * LIFE_PER_HP;
// monstats minHP-maxHP, averaged: druidhawk 20-32, spiritwolf 60-82, fenris 98-130, druidbear 550-750.
const RAVEN_HP = 26;
const SPIRIT_WOLF_HP = 71;
const DIRE_WOLF_HP = 114;
const GRIZZLY_HP = 650;
/** skills.txt's damage columns (HitShift 8): Raven, Summon Spirit Wolf, Summon Fenris (Dire Wolf), Summon Grizzly. */
export const D2_RAVEN = d2Average(2, [1, 1, 1, 1, 1], 4, [1, 1, 1, 1, 1], 8);
export const D2_SPIRIT_WOLF = d2Average(2, [1, 2, 4, 5, 8], 6, [1, 2, 4, 5, 8], 8);
export const D2_DIRE_WOLF = d2Average(7, [2, 3, 6, 8, 11], 12, [2, 3, 6, 9, 13], 8);
export const D2_GRIZZLY = d2Average(30, [10, 15, 20, 26, 30], 60, [10, 15, 20, 26, 30], 8);
/** Dire Wolf's life for the three beasts (ln12: +50%, +25% a level) and Grizzly's damage (ln12: +25%, +10% a level). */
export const DIRE_LIFE = d2Percent(50, 25, 20);
export const GRIZZLY_MIGHT = d2Percent(25, 10, 20);
/**
 * The same at D2 level `d2`: an item's Summon Dire Wolf or Summon Grizzly (Wolfhowl's level 15, Beast's 13) gives its
 * beast D2's at the item's level (HOR-5261), +400% life and +145% damage, where it gave a maxed one's 525% and 215%.
 */
export const direLife = (d2: number) => d2Percent(50, 25, d2);
export const grizzlyMight = (d2: number) => d2Percent(25, 10, d2);
/** Ravens: min(lvl, 5) of them (petmax, Param2), each with 12 attacks and one more a level (ln56). */
export const ravenCap = (l: number) => Math.min(formLevel(l), 5);
export const ravenHits = (l: number) => 12 + formLevel(l) - 1;
export const ravenDamage = (l: number) => petDamage(D2_RAVEN(formLevel(l)));
/** A raven's monster level (calc2: ulvl - 2 + lvl). */
const ravenLevel = (world: World, l: number) => petLevel(world) - 2 + formLevel(l);
/**
 * Poison Creeper (skills.txt Plague Poppy, monstats plaguepoppy), as the summons above were made (HOR-2965): its life
 * its monstats 42-58% at his level, +25% a point past the first (calc1, Param3), and its poison a second Plague
 * Poppy's EMin/EMax (12-16, +7/12/15/17/19 a level, 256ths of a point a frame), each LIFE_PER_HP times D2's. HOR-212
 * left it at 100 life +35 a level and 8 poison +4: at 8 points 345 life and 36 a second against monsters of four
 * times D2's life, where D2's comes to about 9,400 and 86. Crowded, it died as it rose, and its bites barely showed.
 */
const CREEPER_HP = 50;
const CREEPER_LIFE = 0.25;
const D2_CREEPER = d2Average(12, [7, 12, 15, 17, 19], 16, [7, 12, 15, 17, 19], 8);
/**
 * Never under HOR-212's 100 +35 a level (HOR-2988): D2's at his level is a quarter of it at level 1 (21 against 100)
 * and only passes it near level 10, so early in a run the creeper had less life than before.
 */
const OLD_CREEPER_LIFE = linear(100, 35);
export const creeperLife = (world: World, l: number) => Math.max(OLD_CREEPER_LIFE(l), petLife(CREEPER_HP, petLevel(world)) * (1 + CREEPER_LIFE * (formLevel(l) - 1)));
const creeperPoison = (l: number) => petDamage((D2_CREEPER(formLevel(l)) * D2_FPS) / 256);
/** Spirit wolves: min(lvl, 5) (Param3); dire wolves min(lvl, 3) (Param3). */
export const SPIRIT_WOLVES = 5;
export const DIRE_WOLVES = 3;
/** The pack's blows on its cards, each at the step that raises it (before Ravenlore, Heart of Wolverine and his might). */
export const PACK_BLOWS = {
  spiritWolf: Math.round(petDamage(D2_SPIRIT_WOLF(20))),
  direWolf: Math.round(petDamage(D2_DIRE_WOLF(20))),
  grizzly: Math.round(petDamage(D2_GRIZZLY(20)) * (1 + GRIZZLY_MIGHT)),
};
/** Oak Sage's maximum life (+30%, +5% a level), Heart of Wolverine's damage (+20%, +7%) and Attack Rating (+25%, +7%), and Barbs' thorns (+50%, +10%). */
export const oakLife = (l: number) => d2Percent(30, 5, lifeLevel(l, SKILL_LEVELS));
export const WOLVERINE_DAMAGE = d2Percent(20, 7, 20);
export const WOLVERINE_RATING = d2Percent(25, 7, 20);
export const BARBS_THORNS = d2Percent(50, 10, 20);

// ——— Passives, per level ———

const FERAL_PHYSICAL = 0.08;
// Rabies: poison damage a second its bite adds, for RABIES_TIME. MAX_RABID bounds how many carry it at once.
const RABIES_POISON = 8;
const RABIES_TIME = 4;
const MAX_RABID = 160;
/**
 * Its plague, D2's (HOR-1259; D2MOO SrvDo121, MissMode SrvDo30, SrvHit53/SrvDmg11): while a bitten monster carries it,
 * every Param1 4 frames its rabiesplague sends a rabiescontagion at a random point of the square Param2 7 subtiles
 * either side of it. The contagion flies Vel 5 for Range 20 frames (at the game's Fire Bolt scale, sorceress.ts: 59
 * px) and passes the poison to the first monster it touches, for the time the carrier has left, at least 10 frames;
 * that one spreads it in turn. The plague stops with its carrier.
 */
export const RABIES_HOP_EVERY = 4 / 25;
export const RABIES_HOP_SQUARE = 7 * 16;
export const RABIES_HOP = ((420 * 5) / 20) * ((1.4 * 20) / 50);
export const RABIES_LEAST = 10 / 25;
/** Hunger: the share of a blow's damage it heals him (Feral Rage's 2% life drink, moved here and for both forms). */
/** Hunger's life stolen, a dm 0 → 30 at the D2 level (HOR-745). */
const HUNGER_LEECH = dmShare(0, 30);
/** Fire Claws' +% fire damage a level (its mastery here, which D2's has none of). */
const FIRE_CLAWS = 0.1;
/**
 * Fire Claws' own fire as D2's (HOR-4942): skills.txt EMin/EMax 15-20, +8/12/20-22/24-26/30-34 a level (HitShift 8), at
 * the passive's D2 level, added to every claw and paw blow as gear's fire is (items.ts fireClawsAdds): 253 at 20 points.
 * It was 10% a level of the blow as fire, its share of a weapon blow rather than D2's flat fire.
 */
const D2_FIRE_CLAWS = d2Average(15, [8, 12, 20, 24, 30], 20, [8, 12, 22, 26, 34], 8);
/** Fire Claws' synergies (EDmgSymPerCalc): 22% a hard point of Firestorm, Molten Boulder, Volcano and Eruption. */
const FIRE_CLAWS_SYNERGY = 22;
const FIRE_CLAWS_SOURCES = ['firestorm', 'moltenBoulder', 'volcano', 'eruption'] as const;
const CYCLONE_COLD = 0.1;
// Cyclone Armor by D2 1.14's skills.txt (HOR-5085): the D2 points of fire, cold and lightning damage it absorbs before
// his life (aurastat bonearmor, ln12: Param1 40, Param2 12 a level), +7% a hard point of Twister, Tornado and Hurricane
// (Param8; D2's synergies count no +skills), in his life's points (LIFE_SCALE). It was fire, cold and lightning
// resistance, dm 0 → 50 at the D2 level (HOR-745), which left his casters and summoner at −26 under Hell's penalty, dying
// 2-5 times as often as the median build with 90-96% of their killing blows elemental (HOR-4942's baseline). D2's takes
// all of each such hit until it's spent, breaks, and the Druid casts it again; here it takes all of each (CYCLONE_SHARE)
// and grows back whole in CYCLONE_REGROW seconds, as an auto-cast game recasts it. Bone Armor's 30 left the Druid
// Summoner, who holds no wind, a pool of some 2,200 a 30 s, 70 a second: he died more than with the resistance (6.4 →
// 8.2 a 1,000 kills, the depth test's T30-100); D2's Druid recasts it the moment it breaks. Bone Armor's half of each
// hit left Wind's lightning one-shots (Gloams, Mind Blisters) half through a full pool; all of it, as D2's, soaks them.
/** What each hard point of Twister, Tornado and Hurricane adds to Cyclone Armor (Param8). */
export const CYCLONE_WIND = 0.07;
/** The D2 points Cyclone Armor absorbs at D2 level `d2`, with `winds` hard points of Twister, Tornado and Hurricane. */
export const cycloneAbsorb = (d2: number, winds = 0) => (d2 > 0 ? (40 + 12 * (d2 - 1)) * (1 + CYCLONE_WIND * winds) : 0);
/** Seconds Cyclone Armor takes to grow back whole. */
export const CYCLONE_REGROW = 10;
/** The share of each fire, cold and lightning hit Cyclone Armor takes while it lasts. */
export const CYCLONE_SHARE = 1;
const CYCLONE_ELEMENTS: readonly Element[] = ['fire', 'cold', 'lightning'];
/** Cyclone Armor at its level `l`, in his life's points, without the winds: the card's number. */
const cycloneLife = (l: number) => Math.round(cycloneAbsorb(d2Level(l, 5)) * LIFE_SCALE);
const BEAST_MASTERY = 0.15;
const SPIRIT_MASTERY = 0.12;

// Stuns hold this long by rank: bosses shake them off sooner.
const STUN_BY_RANK: Record<EnemyRank, number> = { normal: 1, champion: 0.7, boss: 0.4, actBoss: 0.2, breakable: 0 };
// Bosses barely budge when knocked back; act bosses not at all.
const STEADINESS: Record<EnemyRank, number> = { normal: 1, champion: 0.7, boss: 0.3, actBoss: 0, breakable: 0 };
const MAX_STUN_MARKS = 40;

// ——— His passive levels ———

/** Passive levels that aren't plain Player stats. A new Player each run starts from none. */
interface Him {
  lycan: number;
  feral: number;
  rabies: number;
  hunger: number;
  beast: number;
  spirit: number;
  fireClaws: number;
  /**
   * His own levels of Feral Rage and Cyclone Armor (PassiveDef.refresh's `own`), where `feral` and the absorb's level
   * count gear's too (HOR-5261): what an item gives is D2's skill alone, Feral Rage's damage only as a werewolf, Cyclone
   * Armor's absorb at the item's level with no winds and none of our cold damage.
   */
  feralOwn: number;
  cycloneOwn: number;
}
const hims = new WeakMap<Player, Him>();
// Kept and put back around a gear preview (offHero.ts, HOR-8019): its passives' counts, which the preview's syncs move.
keepPlainOffHero('druid', hims);
function him(player: Player) {
  let h = hims.get(player);
  if (!h) hims.set(player, (h = { lycan: 0, feral: 0, rabies: 0, hunger: 0, beast: 0, spirit: 0, fireClaws: 0, feralOwn: 0, cycloneOwn: 0 }));
  return h;
}

// ——— Cyclone Armor's pool (HOR-5085) ———

const cyclones = new WeakMap<World | Player, { pool: number; at: number }>();
// The checksum's (HOR-7090): a pool that takes hits for his life, as Energy Shield's mana does.
sumState('cyclone', (world) => (cyclones.has(world) || (world.merc && cyclones.has(world.merc.player)) ? { hero: cyclones.get(world), merc: world.merc && cyclones.get(world.merc.player) } : undefined));

/**
 * D2's hard points of the wind `id` (skill().blvl): the level he learned it to as D2's 20, or its whole 20 once it has
 * evolved into a wind he holds (Twister into Tornado, Tornado into Hurricane), as skills.ts hardLevel counts them.
 */
function windPoints(world: World, id: 'twister' | 'tornado' | 'hurricane') {
  return skillPoints(world, id);
}

/** D2's hard points of his skill `id`, as windPoints counts the winds': learned to D2's 20, or its 20 once evolved. */
function skillPoints(world: Pick<World, 'held'>, id: keyof typeof druid.skills) {
  const def = druid.skills[id];
  let level = world.held?.find((s) => s.id === id)?.level ?? 0;
  for (let into = def.evolution?.into as keyof typeof druid.skills | undefined, n = 0; into && n < 4; into = druid.skills[into].evolution?.into as keyof typeof druid.skills | undefined, n++) {
    if (world.held?.some((s) => s.id === into)) level = def.maxLevel;
  }
  return d2Level(level, def.maxLevel);
}

/**
 * Cyclone Armor (absorbs.ts): CYCLONE_SHARE of a fire, cold or lightning hit (what's through his resistances) as far as
 * its pool reaches, grown back since the last hit at its whole in CYCLONE_REGROW seconds. Its size is its level's now,
 * gear's +skills in, and the winds' hard points', so gear that gives it to another class gives her the pool too.
 */
function cycloneHit(world: World, damage: number, element?: Element | null) {
  if (!element || !CYCLONE_ELEMENTS.includes(element) || damage <= 0) return 0;
  const p = world.player;
  const winds = p.hireling ? 0 : windPoints(world, 'twister') + windPoints(world, 'tornado') + windPoints(world, 'hurricane');
  // His own at his level with the winds' synergy; an item's (Infinity's level 21, Rain's 15) D2's at the item's level,
  // without (HOR-5261): the greater holds. It went by the item's level here, 5 of 5, D2's 20, the winds in.
  const own = cycloneAbsorb(d2Level(him(p).cycloneOwn, 5), winds);
  const most = Math.max(own, cycloneAbsorb(p.gearPassiveD2?.cycloneArmor ?? 0)) * LIFE_SCALE;
  if (!most) return 0;
  // The mercenary's is his own, as Bone Armor's bone is (a new run brings a new one).
  const owner = p.hireling ? p : world;
  let c = cyclones.get(owner);
  if (!c) cyclones.set(owner, (c = { pool: most, at: world.time }));
  c.pool = Math.min(most, c.pool + (most * (world.time - c.at)) / CYCLONE_REGROW);
  c.at = world.time;
  const taken = Math.min(damage * CYCLONE_SHARE, c.pool);
  c.pool -= taken;
  return taken;
}

// ——— The run's Druid state ———

type FormSkill = 'wearwolf' | 'fury' | 'wearbear' | 'maul' | 'shockWave';
type SpiritKind = 'oakSage' | 'heartOfWolverine' | 'spiritOfBarbs';

interface Spirit {
  kind: SpiritKind;
  level: number;
  sprite: Sprite | null;
  x: number;
  y: number;
  time: number;
  moving: boolean;
  /** Raised by his gear (gearSkills.ts), never in a spirit of his own's place. */
  gear?: boolean;
  /** A gear charge's own D2 level (World.castD2): its thorns' level (HOR-4942). */
  d2?: number;
}

/** The spirits his gear raised, each kind at the highest D2 level of the worn gear casting it (keepGearSpirits). */
type GearSpirits = Partial<Record<SpiritKind, number>>;

interface Volcano {
  x: number;
  y: number;
  until: number;
  rock: number;
  burn: number;
  damage: number;
  /** Its skill modifier (HOR-2581): Ash Field, Caldera, Lava Flow. */
  mod?: string;
}

/** A monster slain in the last few seconds: where it lies and its body on the floor (effects.ts), for the vines. */
interface Fallen {
  x: number;
  y: number;
  at: number;
  body: Corpse | null;
}

type VineKind = 'carrion' | 'solar';
/** What a vine is doing, by its D2 mode: rising (S1), standing (NU), creeping (WL), eating a corpse (A1). */
type VineMode = 'S1' | 'NU' | 'WL' | 'A1';

interface Vine {
  kind: VineKind;
  /** Its evolution's level, past 1 with gear's +skills (cast()'s `gear`, HOR-3915): its meals' worth (vineGift). */
  level: number;
  x: number;
  y: number;
  mode: VineMode;
  modeTime: number;
  facingX: number;
  facingY: number;
  /** The corpse it's going for or eating; it leaves the floor list once the vine starts eating. */
  meal: Fallen | null;
  sprite: Sprite;
}

/** A monster Rabies has bitten: the poison it passes on to those near it while it lives, until `until`. */
interface Rabid {
  dps: number;
  until: number;
  /** When its plague next sends a contagion. */
  next: number;
}

interface Field {
  player: Player;
  /** The form he's drawn as (HeroView.form), the one whose blow came last, or null as himself; and since when. */
  look: FormKind | null;
  lookAt: number;
  /** Each form's swings so far, for its A1 and A2 by turns and Shock Wave's stomp. */
  swings: Record<FormKind, number>;
  maul: { stacks: number; until: number; target?: Enemy | null };
  /** Skill modifiers' own (HOR-2581): Lacerate's mark and stacks, Thorn Nova's store and clock, Hoard's meals, Stillness's clock. */
  lacerate: { target: Enemy | null; stacks: number };
  thorns: { store: number; next: number };
  hoard: number;
  still: number;
  /** The spirit at his heel: his own, else the greatest his gear raised. */
  spirit: Spirit | null;
  /** Every spirit his gear raised, drawn or not: their boons all count (HOR-5811). */
  gearSpirits: GearSpirits;
  volcanoes: Volcano[];
  armageddon: { until: number; next: number; damage: number } | null;
  hurricane: { until: number; tick: number; swirl: number; damage: number } | null;
  /** Fresh corpses, oldest first. */
  fallen: Fallen[];
  vines: Vine[];
  /** The Solar Creeper's meals: stacks of faster recharge, each `haste`, all running out at `until`. */
  sun: { stacks: number; until: number; haste: number };
  rabid: Map<Enemy, Rabid>;
  /** What the upkeep has added to his stats, so it can take it back when it runs out (his life: life.ts lendLife). */
  applied: { speed: number; guard: number; defense: number; weapon: number; haste: number; crit: number; heartCrit: number; hide: number; feral: number };
  stunned: Map<Enemy, { x: number; y: number; until: number }>;
  stunMarks: Map<Enemy, { sprite: Sprite; anim: MissileAnim; age: number }>;
  /** On him: Feral Rage or Maul, front and back. */
  overlays: RidingOverlay[];
}

const fields = new WeakMap<World, Field>();
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('druid', (world) => fields.get(world));
/** Each hero's run state, for what reads the hero alone: his summons' blows on the character screen (HOR-222). */
const heroFields = new WeakMap<Player, Field>();
/** The run being played, for cooldowns (which get no world): Thick Hide's werebear swings slower. */
let current: Field | null = null;

function field(world: World): Field {
  let f = fields.get(world);
  if (!f) {
    f = {
      player: world.player,
      look: null,
      lookAt: -Infinity,
      swings: { wolf: 0, bear: 0 },
      maul: { stacks: 0, until: 0 },
      lacerate: { target: null, stacks: 0 },
      thorns: { store: 0, next: 0 },
      hoard: 0,
      still: 0,
      spirit: null,
      gearSpirits: {},
      volcanoes: [],
      armageddon: null,
      hurricane: null,
      fallen: [],
      vines: [],
      sun: { stacks: 0, until: 0, haste: 0 },
      rabid: new Map(),
      applied: { speed: 0, guard: 0, defense: 0, weapon: 0, haste: 1, crit: 0, heartCrit: 0, hide: 1, feral: 0 },
      stunned: new Map(),
      stunMarks: new Map(),
      overlays: [0, 1].map(() => new RidingOverlay(world)),
    };
    fields.set(world, f);
    heroFields.set(world.player, f);
    barbs(world);
    (world.player.onStruck ??= {}).druidMaul = maulStruck;
  }
  current = f;
  return f;
}

/** The form each form skill takes him into. */
const FORM_OF: Record<FormSkill, FormKind> = { wearwolf: 'wolf', fury: 'wolf', wearbear: 'bear', maul: 'bear', shockWave: 'bear' };

/**
 * Whether a skill he holds and isn't resting, or one his gear casts (World.gearHeld), is `test`'s: Wolfhowl's Werewolf on
 * a Barbarian holds the wolf as a learned one does, where it turned him back the frame it cast (HOR-4538).
 */
function holdsAny(world: World, test: (s: { id: string; level: number }) => boolean) {
  return !!world.held?.some((s) => !s.rested && test(s)) || !!world.gearHeld?.some(test);
}

/** Whether he holds (and isn't resting) a skill of the form `kind`, or his gear casts one. */
export function holdsForm(world: World, kind: FormKind) {
  return holdsAny(world, (s) => FORM_OF[s.id as FormSkill] === kind);
}

/**
 * Werebear's +% Defense (HOR-5089, defense.ts): skills.txt's skill_armor_percent, ln34 25 +6, at the D2 level of the
 * Werebear he holds; Maul's and Shock Wave's bear at its base's most, which they evolve from. 0 without the bear.
 */
function bearDefense(world: World) {
  let level = 0;
  for (const s of [...(world.held ?? []).filter((s) => !s.rested), ...(world.gearHeld ?? [])]) {
    if (FORM_OF[s.id as FormSkill] === 'bear') level = Math.max(level, s.id === 'wearbear' ? s.level : BEAR_LEVELS);
  }
  return level > 0 ? ln(25, 6, d2Level(level, BEAR_LEVELS)) : 0;
}
/** Werebear's levels (skills wearbear maxLevel). */
const BEAR_LEVELS = 8;

/** Whether he holds (and isn't resting) form skill `id`, or his gear casts it. */
function holdsSkill(world: World, id: FormSkill) {
  return holdsAny(world, (s) => s.id === id);
}

// ——— Targeting helpers ———

/** Monsters within his reach, nearest first. */
function inReach(world: World, reach = REACH) {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  return enemiesWithin(world, player.x, player.y, player.radius + reach).sort((a, b) => d2(a) - d2(b));
}

/** Act boss, super unique, champion, then the rest. */
const toughness = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);

function toughest(list: Enemy[]) {
  return list.reduce<Enemy | null>((best, e) => (!best || toughness(e) > toughness(best) ? e : best), null);
}

/** Where a pack is thickest near him: the monster among the nearest with the most others around it. */
function crowdCentre(world: World, radius: number, range = TARGET_RANGE) {
  const near = nearestEnemies(world, 12, range);
  let best: Enemy | null = null;
  let most = -1;
  for (const e of near) {
    const n = enemiesWithin(world, e.x, e.y, radius).length + toughness(e) * 2;
    if (n > most) {
      best = e;
      most = n;
    }
  }
  return best;
}

function face(world: World, e: { x: number; y: number }) {
  const { player } = world;
  const d = SimMath.hypot(e.x - player.x, e.y - player.y);
  if (d < 1) return;
  player.facingX = (e.x - player.x) / d;
  player.facingY = (e.y - player.y) / d;
}

/** Shoves a monster away from `from`. One the blow killed stays where it fell, by its body (the vines find it there). */
function knockBack(world: World, e: Enemy, from: { x: number; y: number }, distance: number) {
  // Only as far as it can stand: a wall or a blocking prop stops it (combat.ts shove, HOR-2160).
  shove(world, e, from, distance * STEADINESS[e.rank]);
}

// ——— Stuns (Twister, Tornado, Maul, Shock Wave) ———

function stun(world: World, f: Field, e: Enemy, duration: number) {
  const time = duration * STUN_BY_RANK[e.rank];
  if (time <= 0 || e.dead) return;
  const until = world.time + time;
  const s = f.stunned.get(e);
  if (s) s.until = Math.max(s.until, until);
  else f.stunned.set(e, { x: e.x, y: e.y, until });
  const anim = world.art.missiles.stun;
  if (anim && !f.stunMarks.has(e) && f.stunMarks.size < MAX_STUN_MARKS) {
    const sprite = new Sprite(anim.frames[0][0]);
    sprite.anchor.set(anim.anchorX, anim.anchorY);
    sprite.blendMode = anim.blend;
    sprite.alpha = effectAlpha(world, 'hero');
    world.layer.addChild(sprite);
    f.stunMarks.set(e, { sprite, anim, age: 0 });
  }
}

/** Stunned monsters stand where they were struck and don't attack; D2's stun overlay circles over their heads. */
function holdStunned(world: World, f: Field, dt: number) {
  for (const [e, s] of f.stunned) {
    if (e.dead || world.time >= s.until) {
      f.stunned.delete(e);
      continue;
    }
    e.x = s.x;
    e.y = s.y;
    e.attackCooldown = Math.max(e.attackCooldown, 0.25);
    e.skillCooldown = Math.max(e.skillCooldown, 0.25);
  }
  for (const [e, m] of f.stunMarks) {
    if (!f.stunned.has(e) || m.sprite.destroyed) {
      m.sprite.destroy();
      f.stunMarks.delete(e);
      continue;
    }
    m.age += dt;
    m.sprite.texture = missileFrame(m.anim, 0, m.age % (m.anim.framesPerDirection / m.anim.fps));
    m.sprite.position.set(e.x, e.y);
    m.sprite.zIndex = e.y + 2;
  }
}

// ——— Wereforms ———

const formLooks = new WeakMap<AnimSet, HeroLook>();

/** The form's composite sheets as a hero look (cached per load), or null when the art wasn't extracted. */
function formLook(world: World, kind: FormKind): HeroLook | null {
  const anims = world.art.summons[FORMS[kind].unit];
  if (!anims?.NU) return null;
  let look = formLooks.get(anims);
  if (!look) {
    look = compositeLook(anims as Partial<Record<PlayerMode, Anim>>, FORMS[kind].unit);
    formLooks.set(anims, look);
  }
  return look;
}

/**
 * Draws him as `kind` (HeroView.form), D2's druidmorph overlay with the turn. Only a look: it costs nothing and gates
 * nothing. One form holds FORM_HOLD before the other takes it.
 */
function showForm(world: World, f: Field, kind: FormKind) {
  const { player } = world;
  if (f.look === kind || (f.look && world.time - f.lookAt < FORM_HOLD)) return;
  f.look = kind;
  f.lookAt = world.time;
  player.sprite.form = formLook(world, kind);
  spawnMissile(world, FORMS[kind].into, player.x, player.y, { follow: player });
}

/** The form he's drawn as, or null as himself: for the tests, which draw nothing (formLook is null with no art). */
export function shownForm(world: World): FormKind | null {
  return fields.get(world)?.look ?? null;
}

/**
 * Draws him as himself again, once he holds no skill of the form he's drawn as; while he holds it, as the form's art in
 * now (HOR-8264): loaded again at another size (classes/art.ts setScale, a phone's Uber Tristram), as himself while it
 * loads, or come in after he turned.
 */
function lookOn(world: World, f: Field) {
  const { player } = world;
  const kind = f.look;
  if (!kind) return;
  if (holdsForm(world, kind)) {
    // Himself while it's loading again: the art it was let go may be freed before the next frame draws.
    const look = formLook(world, kind);
    if (player.sprite.form !== look) player.sprite.form = look;
    return;
  }
  f.look = null;
  player.sprite.form = null;
  if (player.life > 0) spawnMissile(world, FORMS[kind].undo, player.x, player.y, { follow: player });
}

/**
 * A form skill: its form's blow, on its own timer whatever else he casts or holds (HOR-3151), and it draws him as that
 * form once it lands a swing.
 */
function wereform(world: World, level: number, kind: FormKind, attack: (world: World, f: Field, level: number) => boolean) {
  const f = field(world);
  if (!attack(world, f, level)) return false;
  showForm(world, f, kind);
  return true;
}

/** Seconds between the werebear's swings: Thick Hide's (HOR-2581) are slower. */
function bearSwing(world: Caster | null) {
  return BEAR_SWING * (world && option(world, 'wearbear') === 'thickHide' ? THICK_SWING : 1);
}

/**
 * The Attack Rating his form adds, as critical strike chance: the werewolf's (toht, +50% and +15% a level; a maxed
 * one's under Fury), and Fury's and Maul's own (+50% and +7%, +20% and +10% a level, at 20 points).
 */
export function formCrit(skill: FormSkill | null, level: number) {
  if (!skill) return 0;
  const wolf = skill === 'wearwolf' ? formLevel(level) : 20;
  let rating = 0;
  if (skill === 'wearwolf' || skill === 'fury') rating += 100 * d2Percent(50, 15, wolf);
  if (skill === 'fury') rating += 100 * d2Percent(50, 7, 20);
  if (skill === 'maul' || skill === 'shockWave') rating += 100 * d2Percent(20, 10, 20);
  return rating * CRIT_PER_ATTACK_RATING;
}

/** Plays a mode of the form for one swing (A1, A2, SC). */
function animate(world: World, mode: 'A1' | 'A2' | 'SC', duration: number) {
  world.player.action = { mode, time: 0, duration };
}

/** A claw or paw blow: Rabies's bite, a strike (crits apply), D2's blood away from him, a shove, and Hunger's life drink. */
function blow(world: World, e: Enemy, damage: number, knock = 0) {
  if (e.dead) return;
  const { player } = world;
  const h = him(player);
  if (h.rabies > 0) bite(world, field(world), e, RABIES_POISON * h.rabies * power(world, 'poison'));
  // Hunger's life steal joins the blow's own (D2MOO SkillDruid.cpp adds it to the blow's dwLifeLeech), so it leeches as
  // gear's Life Stolen does (strikes.ts): off the physical damage the monster takes, no more than its life, by its
  // Drain and the difficulty's divisor (HOR-1042). It healed off the raw blow, a skeleton's and an immune's in full.
  const s = strikeStats(player);
  const leech = s.lifeLeech;
  s.lifeLeech = leech + HUNGER_LEECH(h.hunger);
  try {
    strike(world, e, damage);
  } finally {
    s.lifeLeech = leech;
  }
  if (knock) knockBack(world, e, player, knock);
}

// ——— Rabies ———

/** Werewolf's Jugular and Werebear's Crushing (HOR-2581): Rabies on what the blow struck, FIERCE times as strong. */
function fiercer(world: World, e: Enemy) {
  const h = him(world.player);
  if (h.rabies > 0 && !e.dead) bite(world, field(world), e, FIERCE * RABIES_POISON * h.rabies * power(world, 'poison'));
}

/** Rabies's bite: D2's poison (its green, afflictions.ts), and the monster carries its plague while it lasts. */
function bite(world: World, f: Field, e: Enemy, dps: number, time = RABIES_TIME) {
  poison(world, e, dps, time);
  // Immune or a prop: nothing to carry.
  if (!isPoisoned(world, e)) return;
  const had = f.rabid.get(e);
  if (!had && f.rabid.size >= MAX_RABID) return;
  f.rabid.set(e, { dps: Math.max(dps, had?.dps ?? 0), until: Math.max(had?.until ?? 0, world.time + time), next: had?.next ?? world.time + RABIES_HOP_EVERY });
}

/** Every carrier's plague sends out its contagions, as long as it lives and carries it. */
function plague(world: World, f: Field) {
  for (const [e, r] of f.rabid) {
    if (e.dead || world.time > r.until) continue;
    for (; r.next <= world.time; r.next += RABIES_HOP_EVERY) contagion(world, f, e, r);
  }
}

/**
 * One contagion: out of the carrier toward a random point of its square, onto the first monster within its flight,
 * which takes the poison for the time the carrier has left.
 */
function contagion(world: World, f: Field, from: Enemy, r: Rabid) {
  const angle = SimMath.atan2((simRandom() * 2 - 1) * RABIES_HOP_SQUARE, (simRandom() * 2 - 1) * RABIES_HOP_SQUARE);
  const dx = SimMath.cos(angle);
  const dy = SimMath.sin(angle);
  let hit: Enemy | null = null;
  let along = Infinity;
  for (const e of enemiesWithin(world, from.x, from.y, RABIES_HOP)) {
    if (e === from) continue;
    // How far along the flight it lies, and how far off it: touched if the contagion passes within its body.
    const t = (e.x - from.x) * dx + (e.y - from.y) * dy;
    const off = Math.abs((e.y - from.y) * dx - (e.x - from.x) * dy);
    if (t > 0 && t < along && off <= e.radius + CONTAGION_SIZE) {
      hit = e;
      along = t;
    }
  }
  if (!hit) return;
  bite(world, f, hit, r.dps, Math.max(RABIES_LEAST, r.until - world.time));
  // The poison's green is Rabies's look; a faint streak marks the jump.
  const tx = hit.x - from.x;
  const ty = hit.y - from.y;
  flash(world, 0.3, from.x, from.y - 20, (g) => g.moveTo(0, 0).lineTo(tx, ty).stroke({ width: 2, color: POISON_TINT, alpha: 0.6 }));
}
/** A contagion's body (missiles.txt rabiescontagion, Size 1). */
const CONTAGION_SIZE = 8;

/** A blow at `target` and a share of it to the others in reach on that side of him. */
function sweep(world: World, target: Enemy, damage: number, knock: number, round = false, cleave = CLEAVE) {
  const { player } = world;
  const ax = target.x - player.x;
  const ay = target.y - player.y;
  const a = SimMath.hypot(ax, ay) || 1;
  blow(world, target, damage, knock);
  for (const e of inReach(world, REACH + 16)) {
    if (e === target) continue;
    const bx = e.x - player.x;
    const by = e.y - player.y;
    // Everything on that side of him: a survivors sweep (D2's blows stop at one monster).
    if (round || (ax * bx + ay * by) / (a * (SimMath.hypot(bx, by) || 1)) >= 0) blow(world, e, damage * cleave, knock / 2);
  }
}

/**
 * Damage for his claws, weapon blows (skills.txt SrcDam 128): his Attack Damage on the physical masteries and Strength,
 * Fire Claws' fire is on the blow itself, as gear's is (fireClawsFire, HOR-4942).
 */
function clawPower(world: Caster) {
  return attackPower(world, 'physical');
}

/**
 * Fire Claws' fire on his weapon blows, average D2 points (HOR-4942): D2's at the passive's D2 level, raised 22% a hard
 * point of each of its fire sources at SYNERGY_SCALE. Kept on the blow (keepBuffs, items.ts fireClawsAdds), so a crit
 * doubles its physical part alone and the fire is resisted as fire.
 */
export function fireClawsFire(world: Pick<World, 'player' | 'held'>) {
  const level = him(world.player).fireClaws;
  if (level <= 0) return 0;
  const points = FIRE_CLAWS_SOURCES.reduce((sum, id) => sum + skillPoints(world, id), 0);
  return D2_FIRE_CLAWS(passiveLevel(level)) * (1 + (FIRE_CLAWS_SYNERGY * SYNERGY_SCALE * points) / 100);
}

/** The werewolf's claws: A1 and A2 by turns at the toughest monster in reach, sweeping those beside it. */
function wolfClaws(world: World, f: Field, level: number) {
  const target = toughest(inReach(world));
  if (!target) return false;
  face(world, target);
  const time = wolfSwing(level) * castShare(world.player);
  animate(world, f.swings.wolf++ % 2 ? 'A2' : 'A1', time);
  // Rend (HOR-2581): the sweep all round, the claw weaker; Jugular: no sweep, the claw harder; Storm Claws: half lightning.
  const mod = option(world, 'wearwolf');
  const damage = wolfHit(world, level) * (mod === 'rend' ? REND : mod === 'jugular' ? FIERCE_CLAW : mod === 'stormClaws' ? STORM : 1);
  schedule(world, time * 0.5, () => {
    // Jugular: a harder claw, its Rabies twice as strong on what it strikes, half the sweep's share (as Crushing's
    // splash): FIERCE_SWEEP alone on the harder claw was the plain sweep again.
    sweep(world, target, damage, 4, mod === 'rend', mod === 'jugular' ? CLEAVE * FIERCE_SWEEP : CLEAVE);
    if (mod === 'jugular') fiercer(world, target);
  });
  return true;
}

/**
 * Fury: a flurry of blows, each at the next monster in reach (the toughest first). A blow whose monster has died or
 * left his reach moves on to the next living one in reach, as D2's do (D2MOO SrvDo013 searches again, the dead
 * filtered out; HOR-1259); with nothing left in reach the flurry ends.
 */
function fury(world: World, f: Field, level: number) {
  const near = inReach(world, FURY_REACH);
  const first = toughest(near);
  if (!first) return false;
  face(world, first);
  // On a boss every blow goes in (the sweeps take the crowd); otherwise blow by blow round the monsters in reach.
  const targets = toughness(first) >= 2 ? [first] : [first, ...near.filter((e) => e !== first)];
  const time = FURY_TIME * castShare(world.player);
  // Rampage (HOR-2581): each kill adds a blow; Lacerate: each blow on the same monster harder; Storm Fangs: half lightning.
  const mod = option(world, 'fury');
  const damage = furyHit(world, level) * (mod === 'rampage' ? RAMPAGE : mod === 'lacerate' ? LACERATE : mod === 'stormFangs' ? STORM_FURY : 1);
  let blows = FURY_BLOWS;
  const swing = (i: number) => {
    let t: Enemy | undefined = targets[i % targets.length];
    const live = inReach(world, FURY_REACH);
    if (t.dead || !live.includes(t)) t = live[i % live.length];
    if (!t) return;
    face(world, t);
    animate(world, i % 2 ? 'A2' : 'A1', time / FURY_BLOWS);
    world.player.action!.time = (time / FURY_BLOWS) * 0.3;
    let hit = damage;
    if (mod === 'lacerate') {
      if (f.lacerate.target === t) f.lacerate.stacks = Math.min(LACERATE_MOST, f.lacerate.stacks + 1);
      else f.lacerate = { target: t, stacks: 0 };
      hit *= 1 + LACERATE_STEP * f.lacerate.stacks;
    }
    // Rampage: every kill of the blow adds one, its sweep's too, not its own monster's alone.
    const struck = mod === 'rampage' ? [t, ...inReach(world, REACH + 16)].filter((e, k, all) => !e.dead && all.indexOf(e) === k) : [];
    sweep(world, t, hit, 3);
    let after = 0;
    for (const e of struck) {
      if (!e.dead || blows >= FURY_BLOWS + RAMPAGE_MOST) continue;
      const extra = blows++;
      schedule(world, (time / FURY_BLOWS) * ++after, () => swing(extra));
    }
  };
  for (let i = 0; i < FURY_BLOWS; i++) schedule(world, (time * i) / FURY_BLOWS, () => swing(i));
  return true;
}

/** The werebear's paw: one heavy blow at the toughest monster in reach, splashing those around it. */
function bearPaw(world: World, f: Field, swing: number, damage: number, onLand?: (target: Enemy) => void, splash = BEAR_SPLASH, share = CLEAVE) {
  const target = toughest(inReach(world, REACH + 6));
  if (!target) return false;
  face(world, target);
  const time = swing * castShare(world.player);
  animate(world, f.swings.bear++ % 2 ? 'A2' : 'A1', time);
  schedule(world, time * 0.5, () => {
    if (target.dead) return;
    blow(world, target, damage, 14);
    if (share > 0) for (const e of enemiesWithin(world, target.x, target.y, splash)) if (e !== target) blow(world, e, damage * share, 10);
    onLand?.(target);
  });
  return true;
}

/** Werebear's paw with its skill modifier (HOR-2581): Wide Swipe's wider, weaker splash; Crushing's none, harder, stunning. */
function bearPawOf(world: World, f: Field, damage: number) {
  const mod = option(world, 'wearbear');
  const swing = bearSwing(world);
  if (mod === 'wideSwipe') return bearPaw(world, f, swing, damage * WIDE_SWIPE, undefined, BEAR_SPLASH * 2, WIDE_SPLASH);
  if (mod === 'crushing') return bearPaw(world, f, swing, damage * FIERCE_CLAW, (t) => (stun(world, f, t, CRUSHING_STUN), fiercer(world, t)), BEAR_SPLASH, CLEAVE * FIERCE_SWEEP);
  return bearPaw(world, f, swing, damage);
}

/**
 * Maul: each blow a charge more on the next (D2's maul state), and full charges stun. `mod` is Maul's option, none
 * under Shock Wave: a base skill's point waits once it evolves (HOR-2581), and Shock Wave has options of its own. `d2`:
 * an item's D2 level, its charges and stuns D2's (gearMaul).
 */
function maul(world: World, f: Field, level: number, mod: string | null | undefined = option(world, 'maul'), d2?: number) {
  if (world.time > f.maul.until) f.maul.stacks = 0;
  const gear = d2 === undefined ? null : gearMaul(d2);
  const most = gear?.charges ?? MAUL_MAX;
  f.maul.stacks = Math.min(most, f.maul.stacks);
  const charged = f.maul.stacks;
  // Grudge (HOR-2581): charges on one monster only, each harder; Quake Paw: the splash grows with them; Retaliate:
  // charges from blows on him (maulStruck), none from his.
  const target = toughest(inReach(world, REACH + 6));
  if (mod === 'grudge' && target && target !== f.maul.target) {
    f.maul.stacks = 0;
    f.maul.target = target;
  }
  const damage = maulHit(world, level, f.maul.stacks * (mod === 'grudge' ? GRUDGE : 1)) * (mod === 'quakePaw' ? QUAKE_PAW : 1);
  const splash = BEAR_SPLASH * (mod === 'quakePaw' ? 1 + f.maul.stacks / MAUL_MAX : 1);
  return bearPaw(
    world,
    f,
    BEAR_SWING,
    damage,
    (t) => {
      if (mod !== 'retaliate') f.maul.stacks = Math.min(most, f.maul.stacks + 1);
      f.maul.until = world.time + MAUL_TIME;
      if (gear) {
        if (charged > 0) stun(world, f, t, gear.stun(charged));
      } else if (f.maul.stacks >= MAUL_MAX) stun(world, f, t, 0.8);
    },
    splash,
  );
}

/**
 * Maul's Retaliate (HOR-2581, Player.onStruck): a monster's blow on the werebear charges his Maul, once a blow however
 * many parts it lands in (Blow.first); an aura's tick is none. Maul's own swings only: Shock Wave's take none.
 */
function maulStruck(world: World, _taken: number, _element: Element | null, _by: Enemy | null, blow: Blow | null) {
  const f = fields.get(world);
  if (!f || !holdsSkill(world, 'maul') || option(world, 'maul') !== 'retaliate' || !blow?.first) return;
  f.maul.stacks = Math.min(MAUL_MAX, f.maul.stacks + 1);
  f.maul.until = world.time + MAUL_TIME;
}

/**
 * Shock Wave: Maul, and every few swings a stomp (the werebear's SC) that sends D2's shockwave out, stunning. The stomp
 * comes with that swing's Maul blow, not in its place, and carries the blow, charges and all, to everything within
 * SHOCK_RADIUS (HOR-1093). D2's Shock Wave is a stun with little damage (skills.txt 10-20 at its first point), a skill
 * beside Maul whose charges stay up while he stomps. Here it's Maul's evolution, and D2's 1.6 s stun (Param1 40 frames)
 * holds a horde out of the paw's reach and splash: with D2's damage the stomp cleared 0.70 of Maul's horde even on top
 * of his blows (the skills audit's arena), so it carries the blow.
 */
function shockWave(world: World, f: Field, level: number) {
  const { player } = world;
  // Earthquake (HOR-2581): wider, rarer, weaker; Tremor: tighter, harder, stunning longer; Molten Stomp: half fire,
  // a ring of burning ground.
  const mod = option(world, 'shockWave');
  const radius = mod === 'earthquake' ? EARTHQUAKE_RADIUS : mod === 'tremor' ? TREMOR_RADIUS : SHOCK_RADIUS;
  if ((f.swings.bear + 1) % (mod === 'earthquake' ? EARTHQUAKE_EVERY : SHOCK_EVERY) !== 0) return maul(world, f, level, null);
  const victims = enemiesWithin(world, player.x, player.y, radius);
  if (!victims.length) return maul(world, f, level, null);
  if (!maul(world, f, level, null)) f.swings.bear++;
  const time = BEAR_SWING * castShare(player);
  animate(world, 'SC', time);
  // The swing's Maul blow at its charges, struck on each: no splash of its own.
  const damage = maulHit(world, level, f.maul.stacks) * (mod === 'earthquake' ? EARTHQUAKE : mod === 'tremor' ? TREMOR : mod === 'moltenStomp' ? MOLTEN : 1);
  schedule(world, time * 0.45, () => {
    if (mod === 'moltenStomp') {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        dealAs(world, 'fire', () => spawnZone(world, player.x + SimMath.cos(a) * radius * 0.6, player.y + SimMath.sin(a) * radius * 0.36, 24, damage * 0.05, 2, 'firestorm'));
      }
    }
    const anim = world.art.missiles.shockwave;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dx = SimMath.cos(a);
      const dy = SimMath.sin(a) * 0.5;
      if (anim) spawnMissile(world, 'shockwave', player.x, player.y, { direction: missileDirection(dx, dy, anim.directions), vx: dx * 260, vy: dy * 260 });
    }
    play('shockWave.travel');
    for (const e of enemiesWithin(world, player.x, player.y, radius)) {
      const d = SimMath.hypot(e.x - player.x, e.y - player.y);
      schedule(world, d / 300, () => {
        if (e.dead) return;
        strike(world, e, damage);
        stun(world, f, e, mod === 'tremor' ? TREMOR_STUN : SHOCK_STUN);
      });
    }
  });
  return true;
}

/**
 * What his forms, spirit and Solar Creeper give him, as stat changes that come and go: each form he holds gives its
 * guard, life (more with Lycanthropy) and Attack Rating (as critical strike chance), both at once when he holds both
 * (HOR-3151), and the werewolf Feral Rage's run speed; the spirit's life, Attack Damage and Attack Rating, the Solar
 * Creeper's faster recharge. Applied as the change from last frame, so passives that scale
 * the same stats in between keep their share.
 */
function keepBuffs(world: World, f: Field) {
  const { player } = world;
  const h = him(player);
  const wolf = holdsForm(world, 'wolf');
  const bear = holdsForm(world, 'bear');
  const boon = spiritBoon(world, f);

  // Feral Rage's charges make the werewolf run faster; neither form does by itself.
  // D2's velocitypercent, into his one speed pool beside FRW's (frw.ts, HOR-588).
  const speed = wolf ? Math.round(100 * feralSpeed(h.feral)) : 0;
  addVelocity(player, speed - f.applied.speed);
  f.applied.speed = speed;
  // Feral Rage an item gives (Wolfhowl's on a Barbarian) works as D2's, only as a werewolf (HOR-5261, skills.txt
  // restrict 2, State1 wolf): its physical damage too. His own gives it whatever form, as his forms gate nothing.
  const feral = wolf ? FERAL_PHYSICAL * Math.max(0, h.feral - h.feralOwn) : 0;
  player.mastery.physical += feral - f.applied.feral;
  f.applied.feral = feral;

  // Heart of Wolverine's Attack Rating for his blows, as his forms' (formCrit): only a form's claws, as his spells
  // take no Attack Rating. Another class's hero, whose gear raised it, takes it on her blows as her gear's Attack
  // Rating (HOR-5811).
  const blows = wolf || bear || player.cls !== 'druid';
  const heartCrit = blows ? 100 * boon.rating * CRIT_PER_ATTACK_RATING : 0;
  const crit = formsCrit(world) + heartCrit;
  strikeStats(player).crit += crit - f.applied.crit;
  f.applied.crit = crit;
  f.applied.heartCrit = heartCrit;

  if (world.time > f.sun.until) f.sun.stacks = 0;
  const haste = 1 - Math.min(SOLAR_MAX, f.sun.stacks * f.sun.haste);
  player.castSpeed *= haste / f.applied.haste;
  f.applied.haste = haste;

  // A form's guard is its Defense (Werebear's skill_armor_percent): Damage Reduced's points, physical (HOR-747).
  // Once Defense is its own stat (HOR-5089), none: Werebear's Defense goes to the roll, and Werewolf's, which D2's doesn't give, goes.
  const guard = asReduced((wolf ? 100 * (1 - FORMS.wolf.guard) : 0) + (bear ? 100 * (1 - FORMS.bear.guard) : 0));
  player.damageReduced = (player.damageReduced ?? 0) + guard - f.applied.guard;
  f.applied.guard = guard;
  const defense = bear ? bearDefense(world) : 0;
  player.defensePercent = (player.defensePercent ?? 0) + defense - f.applied.defense;
  f.applied.defense = defense;
  // Thick Hide (HOR-2581): on top of the bear's guard, 40% off all he takes, whatever its element, while he holds
  // Werebear, as its slower swing (bearSwing): Maul's and Shock Wave's bear has options of its own, and a base skill's
  // point waits once it evolves. It was the guard's physical points alone, 25 raised to 40, which Terror's elemental
  // blows never met.
  const hide = holdsSkill(world, 'wearbear') && option(world, 'wearbear') === 'thickHide' ? 1 - THICK_HIDE : 1;
  player.damageTaken *= hide / f.applied.hide;
  f.applied.hide = hide;

  // Heart of Wolverine's damage for his weapon blows; his spells take none, as in D2. Its damagepercent is Enhanced
  // Damage, added into the blow's pool with Strength's, Feral Rage's and gear's, as D2 adds them (HOR-748): it
  // multiplied his Attack Damage on top, and a Fury or Maul blow at Terror's +12 skills took 7.85 times it (HOR-2253).
  player.blowDamage = (player.blowDamage ?? 0) + boon.damage - f.applied.weapon;
  f.applied.weapon = boon.damage;
  // Fire Claws' fire on his weapon blows (HOR-4942), set again when its level or its sources' points change.
  const claws = fireClawsFire(world);
  if (claws !== (player.fireClaws ?? 0)) fireClawsAdds(player, claws);

  lendHisLife(world, f, wolf, bear, boon);
}

/**
 * Of his own life, beside what Battle Orders lends (HOR-479): his forms' and his spirit's shares, taken again of his life
 * as it is now. A form or spirit fills the life it adds, as D2's do, each form he holds its own. Deep Roots' (HOR-2581)
 * rises and falls with how hurt he is, so it comes empty: filled, each dip below half healed him half again the Oak's
 * life. Alone, it is Kit.keepLife's (HOR-6244), which leaves the rest of keepBuffs to his next frame.
 */
function lendHisLife(world: World, f: Field, wolf = holdsForm(world, 'wolf'), bear = holdsForm(world, 'bear'), boon = spiritBoon(world, f)) {
  const { player } = world;
  lendLife(player, 'druid', (wolf ? FORMS.wolf.life : 0) + (bear ? FORMS.bear.life : 0) + (wolf || bear ? lycanLife(him(player).lycan) : 0));
  lendLife(player, 'druidSpirit', boon.life, oakOption(world, f) !== 'deepRoots');
}

/**
 * The Attack Rating his forms add, as critical strike chance (formCrit): the best of his werewolf's skills' and the best
 * of his werebear's, both when he holds both.
 */
function formsCrit(world: World) {
  let wolf = 0;
  let bear = 0;
  const take = (s: { id: string; level: number }) => {
    const kind = FORM_OF[s.id as FormSkill];
    if (!kind) return;
    const crit = formCrit(s.id as FormSkill, s.level);
    if (kind === 'wolf') wolf = Math.max(wolf, crit);
    else bear = Math.max(bear, crit);
  };
  for (const s of world.held ?? []) if (!s.rested) take(s);
  // And his gear's (HOR-4538).
  for (const s of world.gearHeld ?? []) take(s);
  return wolf + bear;
}

/** Feral Rage while he's a wolf, Maul's stacks while he's a bear, with their D2 overlays in front of and behind him. */
function drawOverlays(world: World, f: Field, dt: number) {
  const { player } = world;
  let front: string | null = null;
  let back: string | null = null;
  if (f.look === 'wolf' && him(player).feral > 0) {
    const big = him(player).feral >= 3;
    front = big ? 'feralrage5' : 'feralrage1';
    back = big ? 'feralrage5back' : 'feralrage1back';
  } else if (f.look === 'bear' && f.maul.stacks > 0 && world.time <= f.maul.until) {
    const big = f.maul.stacks >= MAUL_MAX;
    front = big ? 'maul5' : 'maul1';
    back = big ? 'maul5back' : 'maul1back';
  }
  f.overlays[0].update(back, player.x, player.y, dt, true);
  f.overlays[1].update(front, player.x, player.y, dt, false);
}

// ——— Spirits ———

const SPIRIT_UNITS: Record<SpiritKind, string> = {
  oakSage: 'oakSage',
  heartOfWolverine: 'heartOfWolverine',
  spiritOfBarbs: 'spiritOfBarbs',
};
const SPIRIT_RANK: Record<SpiritKind, number> = { oakSage: 0, heartOfWolverine: 1, spiritOfBarbs: 2 };
/** Each spirit's levels here (its SkillDef's maxLevel): Oak Sage's 8, the evolutions' one. */
const SPIRIT_LEVELS: Record<SpiritKind, number> = { oakSage: SKILL_LEVELS, heartOfWolverine: 1, spiritOfBarbs: 1 };
/** Where the spirit keeps, from his feet: up and to his left, so it stands behind him rather than over him. */
const SPIRIT_HEEL = { x: -58, y: -26 };
const SPIRIT_SPEED = 240;
/** A spirit's sheets play at their animdata.d2 rates (an Oak Sage's 12.5, Heart of Wolverine's walk 22.7); this stands in without them. */
const SPIRIT_FPS = 12.5;

/**
 * What his spirits give: his own's, and each his gear raised (gearSpiritBoon) beside it (HOR-5811: Wisp Projector's
 * three at once). Each boon is one spirit's: Oak Sage's life, Heart of Wolverine's damage and Attack Rating, Barbs'
 * thorns; where two give the same one (his Oak Sage and the gear's, Heart of the Oak's and Wisp Projector's, or the Oak
 * Sage's life his own Heart of Wolverine keeps), the stronger counts, never both.
 */
export function spiritBoon(world: Caster, f: { spirit: SpiritLike | null; gearSpirits?: GearSpirits }, summons = false) {
  const boon = f.spirit && !f.spirit.gear ? ownSpiritBoon(world, f.spirit, summons) : { life: 0, damage: 0, rating: 0, thorns: 0 };
  for (const [kind, d2] of gearSpiritsOf(f)) {
    const gear = gearSpiritBoon(kind, d2);
    boon.life = Math.max(boon.life, gear.life);
    boon.damage = Math.max(boon.damage, gear.damage);
    boon.rating = Math.max(boon.rating, gear.rating);
    boon.thorns = Math.max(boon.thorns, gear.thorns);
  }
  return boon;
}

type SpiritLike = { kind: SpiritKind; level: number; gear?: boolean; d2?: number };

/** The spirits his gear raised and their D2 levels: Field.gearSpirits, and the one at his heel if the gear's. */
function gearSpiritsOf(f: { spirit: SpiritLike | null; gearSpirits?: GearSpirits }) {
  const all: GearSpirits = { ...f.gearSpirits };
  const s = f.spirit;
  if (s?.gear) all[s.kind] = Math.max(all[s.kind] ?? 0, s.d2 ?? s.level);
  return Object.entries(all) as [SpiritKind, number][];
}

/**
 * What his own spirit gives: Oak Sage's maximum life; Heart of Wolverine's damage and Attack Rating for physical
 * attacks on top, with a maxed Oak Sage's life; Barbs all of it and its thorns. Spirit Keeper adds its share to each.
 */
function ownSpiritBoon(world: Caster, s: SpiritLike, summons = false) {
  const mastery = 1 + SPIRIT_MASTERY * him(world.player).spirit;
  if (s.kind === 'oakSage') return { life: oakLife(s.level) * mastery * oakShare(world), damage: 0, rating: 0, thorns: 0 };
  const boost = evolvedBoost(s.level) * mastery;
  // A base skill's option waits once it evolves (HOR-2581): Oak Sage's on its life, Heart of Wolverine's on its damage,
  // each the spirit's own while it's the one with him.
  return {
    // A maxed Oak Sage's life, grown with gear's +skills as the Oak Sage's would (HOR-390): never less than it gave.
    life: oakLife(SKILL_LEVELS + s.level - 1) * mastery,
    damage: WOLVERINE_DAMAGE * boost * (s.kind === 'heartOfWolverine' ? heartShare(world, summons) : 1),
    rating: WOLVERINE_RATING * boost,
    thorns: s.kind === 'spiritOfBarbs' ? BARBS_THORNS * boost * barbsShare(world) : 0,
  };
}

/**
 * A spirit his gear raised, at the item's D2 level `d2` (HOR-5261, the owner: an item gives its skill at its level and
 * only that skill): D2 1.14's skills.txt at that level, with no Spirit Keeper, option or evolution's carry. Oak Sage's
 * maximum life, +30% and 5% a level; Heart of Wolverine's damage, +20% and 7% a level, and Attack Rating, +25% and 7%,
 * with no life; Spirit of Barbs' thorns, 50% and 10% a level (110% at Wisp Projector's 7, HOR-4942), with neither. Heart
 * of Wolverine and Barbs from Wisp Projector gave any class a maxed Oak Sage's life, about +125%.
 */
export function gearSpiritBoon(kind: SpiritKind, d2: number) {
  return {
    life: kind === 'oakSage' ? d2Percent(30, 5, d2) : 0,
    damage: kind === 'heartOfWolverine' ? d2Percent(20, 7, d2) : 0,
    rating: kind === 'heartOfWolverine' ? d2Percent(25, 7, d2) : 0,
    thorns: kind === 'spiritOfBarbs' ? d2Percent(50, 10, d2) : 0,
  };
}

/**
 * Oak Sage's option (HOR-2581) while the Oak Sage is the spirit with him. Heart of Wolverine and Barbs give its life
 * in full, with none of its options: a base skill's point waits once it evolves (Sap's regeneration and Heartwood's
 * share for his summons with it). A gear Oak Sage has none (HOR-5261).
 */
function oakOption(world: Caster, f: { spirit: { kind: SpiritKind; gear?: boolean } | null }) {
  return f.spirit?.kind === 'oakSage' && !f.spirit.gear ? option(world, 'oakSage') : undefined;
}

/** Oak Sage's options (HOR-2581): Deep Roots more when he's low, less when not; Sap none (it heals instead); Heartwood half. */
function oakShare(world: Caster) {
  const { player } = world;
  switch (option(world, 'oakSage')) {
    case 'deepRoots':
      return player.life < DEEP_ROOTS_LIFE * player.maxLife ? 2 : 0.5;
    case 'sap':
      return 0;
    case 'heartwood':
      return 0.5;
  }
  return 1;
}

/** Heart of Wolverine's options (HOR-2581): Pack Heart with the crowd, Hunter's Heart with an elite near, Lone Wolf his alone. */
function heartShare(world: Caster, summons: boolean) {
  const mod = option(world, 'heartOfWolverine');
  if (mod === 'loneWolf') return summons ? 0 : LONE_WOLF;
  if (!('enemies' in world)) return 1;
  const w = world as World;
  const { player } = w;
  if (mod === 'packHeart') return 0.5 + Math.min(1, enemiesWithin(w, player.x, player.y, 200).length / PACK_HEART_SWARM);
  if (mod === 'huntersHeart') return enemiesWithin(w, player.x, player.y, 300).some((e) => e.rank !== 'normal') ? HUNTER_HEART : HUNTER_HEART_REST;
  return 1;
}

/** Spirit of Barbs' Vengeance (HOR-2581): thorns harder when he's low, softer when not. */
function barbsShare(world: Caster) {
  if (option(world, 'spiritOfBarbs') !== 'vengeance') return 1;
  return world.player.life < VENGEANCE_LIFE * world.player.maxLife ? VENGEANCE : VENGEANCE_REST;
}

/** Oak Sage's Heartwood (HOR-2581): his summons take its life in full, with Spirit Keeper's share as his. */
function heartwood(world: World) {
  const f = heroFields.get(world.player);
  if (!f || oakOption(world, f) !== 'heartwood') return 1;
  return 1 + oakLife(f.spirit!.level) * (1 + SPIRIT_MASTERY * him(world.player).spirit);
}

/**
 * Raises a spirit of `kind`, or keeps the one he has up to date; false when it was already there. His gear raises one
 * on its own (gearSkills.ts: a "+N to <spirit>" he doesn't hold, HOR-4537), so what it raises never takes his own's
 * place, and his own takes the gear's, as his traps and golems do (assassin.ts trapRoom, necromancer.ts raise). Every
 * spirit the gear raises counts (Field.gearSpirits, HOR-5811), and the greatest of them is drawn unless his own is.
 */
function summonSpirit(world: World, kind: SpiritKind, level: number) {
  const f = field(world);
  const s = f.spirit;
  if (isGearCast(world.source)) {
    // A proc's or a charge's D2 level; a "+N" line's (HOR-5884, the owner: N of this game's levels) the D2 level its
    // level stands for here, as lifeLevel counts his own (Oak Sage's 8 standing for D2's 20, an evolution's one level).
    const d2 = world.castD2 ?? lifeLevel(level, SPIRIT_LEVELS[kind]);
    const fresh = f.gearSpirits[kind] === undefined;
    f.gearSpirits[kind] = Math.max(f.gearSpirits[kind] ?? 0, d2);
    if (s?.kind === kind && s.gear) Object.assign(s, { level, d2: f.gearSpirits[kind] });
    else if (!s || (s.gear && SPIRIT_RANK[s.kind] < SPIRIT_RANK[kind])) drawSpirit(world, f, kind, level, d2);
    return fresh;
  }
  if (s && s.kind === kind) {
    s.level = level;
    delete s.gear;
    return false;
  }
  // An evolved skill's spirit takes over from the last; a lesser one never replaces a greater.
  if (s && !s.gear && SPIRIT_RANK[s.kind] > SPIRIT_RANK[kind]) return false;
  drawSpirit(world, f, kind, level);
  return true;
}

/** Puts a spirit of `kind` at his heel in the last one's place: the gear's at D2 level `d2`, else his own. */
function drawSpirit(world: World, f: Field, kind: SpiritKind, level: number, d2?: number) {
  f.spirit?.sprite?.destroy();
  const { player } = world;
  const x = player.x + SPIRIT_HEEL.x;
  const y = player.y + SPIRIT_HEEL.y;
  const anims = world.art.summons[SPIRIT_UNITS[kind]];
  let sprite: Sprite | null = null;
  if (anims?.NU) {
    sprite = new Sprite(anims.NU.frames[0][0]);
    sprite.anchor.set(anims.NU.anchorX, anims.NU.anchorY);
    world.layer.addChild(sprite);
  }
  f.spirit = { kind, level, sprite, x, y, time: 0, moving: false, ...(d2 !== undefined && { gear: true, d2 }) };
  play(`${SPIRIT_UNITS[kind]}.spawn`);
}

/**
 * The spirits his gear raised last while the gear casting them is worn (World.gearHeld), each at its highest item's D2
 * level: two items raising one kind count once, the higher (HOR-5811). Taken off, its spirits go, and the one drawn
 * gives its place to the greatest left.
 */
function keepGearSpirits(world: World, f: Field) {
  const worn: GearSpirits = {};
  for (const g of world.gearHeld ?? []) if (Object.hasOwn(SPIRIT_RANK, g.id)) worn[g.id as SpiritKind] = Math.max(worn[g.id as SpiritKind] ?? 0, g.d2 ?? g.level);
  for (const kind of Object.keys(f.gearSpirits) as SpiritKind[]) {
    if (worn[kind] === undefined) delete f.gearSpirits[kind];
    else f.gearSpirits[kind] = worn[kind];
  }
  const s = f.spirit;
  if (!s?.gear) return;
  if (f.gearSpirits[s.kind] !== undefined) {
    s.d2 = f.gearSpirits[s.kind];
    return;
  }
  s.sprite?.destroy();
  f.spirit = null;
  const next = (Object.keys(f.gearSpirits) as SpiritKind[]).sort((a, b) => SPIRIT_RANK[b] - SPIRIT_RANK[a])[0];
  if (next) drawSpirit(world, f, next, f.gearSpirits[next]!, f.gearSpirits[next]);
}

/** The spirit keeps at his heel, drawn with its D2 sheets. */
function spiritOn(world: World, f: Field, dt: number) {
  const s = f.spirit;
  if (!s) return;
  const { player } = world;
  s.time += dt;
  // Oak Sage's Sap (HOR-2581): his life back a little a second.
  if (s.kind === 'oakSage' && oakOption(world, f) === 'sap' && player.life > 0) player.life = Math.min(player.maxLife, player.life + SAP * player.maxLife * dt);
  // Spirit of Barbs' Thorn Nova: what's kept goes out round him every so often.
  if (f.thorns.store > 0 && world.time >= f.thorns.next) {
    const store = f.thorns.store;
    f.thorns = { store: 0, next: world.time + THORN_NOVA_EVERY };
    dealAs(world, 'physical', () => damageArea(world, player.x, player.y, THORN_NOVA_RADIUS, store));
    flash(world, 0.3, player.x, player.y, (g) => g.circle(0, 0, THORN_NOVA_RADIUS).stroke({ width: 3, color: 0x9a7a3a }));
  }
  const tx = player.x + SPIRIT_HEEL.x;
  const ty = player.y + SPIRIT_HEEL.y;
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = SimMath.hypot(dx, dy);
  if (d > 600) {
    s.x = tx;
    s.y = ty;
  } else if (d > 4) {
    const step = Math.min(d, SPIRIT_SPEED * (d > 120 ? 1.6 : 1) * dt);
    s.x += (dx / d) * step;
    s.y += (dy / d) * step;
  }
  s.moving = d > 12;
  if (!s.sprite || s.sprite.destroyed) return;
  const anims = world.art.summons[SPIRIT_UNITS[s.kind]];
  const anim = (s.moving ? anims?.WL : anims?.NU) ?? anims?.NU;
  if (!anim) return;
  s.sprite.texture = animFrame(anim, 0, s.time, anim.fps ?? SPIRIT_FPS);
  s.sprite.anchor.set(anim.anchorX, anim.anchorY);
  s.sprite.position.set(s.x, s.y);
  s.sprite.zIndex = s.y;
  // VIDEO OPTIONS' SUMMONS (HOR-8666).
  s.sprite.alpha = summonOpacity();
}

/**
 * Spirit of Barbs: monsters that strike him are hurt back. Hooked in front of the hit (Player.avoidHit runs before each
 * one lands), so it never stops a hit; the hurt goes to whatever is pressed against him. It answers every hit
 * Player.avoidHit sees: a melee blow before his shield's block roll (enemies.ts strike, combat.ts blockHit), so a blow
 * he then blocks too, and a missile's or a blast's hit (combat.ts hurtPlayer), its thorns to what's in reach, not the
 * shooter. D2's thorns answer only a melee blow that lands: a departure in his favour, kept (HOR-3920).
 */
function barbs(world: World) {
  const { player } = world;
  const before = player.avoidHit;
  player.avoidHit = (w, damage, melee) => {
    if (before?.(w, damage, melee)) return true;
    const f = fields.get(w);
    // A missile with nothing to deal (its poison alone, monsterMissiles.ts) has nothing to send back.
    if (!f || damage <= 0) return false;
    // His own Barbs or his gear's, the stronger, never both (HOR-5811). Gear's answers as D2's thorns do (HOR-4942): a
    // melee blow alone, onto its striker alone; a missile's hit his own alone.
    const own = f.spirit?.kind === 'spiritOfBarbs' && !f.spirit.gear ? ownSpiritBoon(w, f.spirit).thorns : 0;
    const worn = gearSpiritsOf(f).find(([kind]) => kind === 'spiritOfBarbs');
    const fromGear = worn && melee ? gearSpiritBoon('spiritOfBarbs', worn[1]).thorns : 0;
    const gear = fromGear > own;
    const thorns = gear ? fromGear : own;
    if (thorns <= 0) return false;
    // D2's thorns: the blow's share in D2's points (DAMAGE_PER_D2 times them here) against monster life.
    const back = (damage / DAMAGE_PER_D2) * thorns * LIFE_PER_HP;
    // Thorns return the blow as physical damage (HOR-1029). Thorn Nova (HOR-2581) keeps them for its nova; Bramble
    // spreads them, each less.
    const mod = gear ? undefined : option(w, 'spiritOfBarbs');
    if (mod === 'thornNova') {
      f.thorns.store += back;
      return false;
    }
    dealAs(w, 'physical', () => {
      if (gear && melee) return strike(w, melee, back);
      for (const e of inReach(w, BARBS_REACH).slice(0, mod === 'bramble' ? BRAMBLE_MOST : 3)) strike(w, e, back * (mod === 'bramble' ? BRAMBLE : 1));
    });
    return false;
  };
}

// ——— Summons ———

interface Beast {
  group: string;
  /** How many may stand; a skill modifier's count (HOR-2581) reads the hero's options. */
  cap: number | ((world: World) => number);
  make: (world: World) => { def: MinionDef; stats: { life: number; damage: number } };
}

/** How many of `beast` may stand: a whole count (Thicket's half again rounds up), none below 0 (Alpha's wolves). */
const capOf = (world: World, beast: Beast) => Math.max(0, Math.ceil(typeof beast.cap === 'number' ? beast.cap : beast.cap(world)));

/**
 * What a beast is raised under (MinionDef.mod): its skill's option and the others' fixed in it as it rises (Rabid
 * Pack's poisoning bite), joined; null for none.
 */
const modKey = (...ids: (string | false | null | undefined)[]) => ids.filter(Boolean).join(' ') || null;

// His beasts deal as their group (minions.ts), each its skill's: its option's conversion reaches them (HOR-2581).
Object.assign(MOD_SOURCES, { raven: 'raven', creeper: 'plaguePoppy', spiritWolf: 'summonSpiritWolf', direWolf: 'summonFenris', grizzly: 'summonGrizzly' });

/**
 * Raises one more of each beast in `pack` that has room, beside him; brings the ones already up to date. A change in
 * the skill window reaches the beasts standing (HOR-2581): those raised under another option go back (retireStale),
 * as what one does is fixed as it rises (a stun, a blinding peck, an endless raven), and a count an option lowered is
 * kept to (Champion after Legion, Thicket's creepers under a vine).
 */
function raisePack(world: World, pack: Beast[]) {
  let raised = false;
  const { player } = world;
  // Gear's charges and procs (Crescent Moon's Spirit Wolf, Cranebeak's Raven) raise beasts of their own, with none of his
  // options (HOR-5261): never in a group his own skill has raised, which his own cast takes back, as his traps and
  // golems do (necromancer.ts raise).
  const gear = isGearCast(world.source);
  if (gear) pack = pack.filter((beast) => !minionsOf(world, beast.group).some((m) => !m.def.gear));
  else for (const beast of pack) for (const m of minionsOf(world, beast.group)) if (m.def.gear) killMinion(m);
  if (!pack.length) return false;
  const made = pack.map((beast) => {
    const { def, stats } = beast.make(world);
    if (gear) def.gear = true;
    retireStale(world, beast.group, def.mod);
    trim(world, beast.group, capOf(world, beast));
    return { beast, def, stats, have: minionsOf(world, beast.group) };
  });
  for (const { stats, have } of made) for (const m of have) refreshMinion(m, stats);
  if (made.every(({ beast, have }) => have.length >= capOf(world, beast))) return false;
  for (const { beast, def, stats, have } of made) {
    if (have.length >= capOf(world, beast)) continue;
    const angle = simRandom() * Math.PI * 2;
    const m = spawnMinion(world, def, player.x + SimMath.cos(angle) * 46, player.y + SimMath.sin(angle) * 30);
    refreshMinion(m, stats);
    m.life = m.maxLife;
    raised = true;
  }
  // Groups the pack no longer has (the ravens' place taken by wolves) go.
  return raised;
}

/** Ravenlore's share on a summon's life and damage. */
function beastBonus(world: Caster) {
  return 1 + BEAST_MASTERY * him(world.player).beast;
}

/** Heart of Wolverine's damage on his summons' blows, while it (or Barbs) is with him. */
function wolverine(world: Caster) {
  const f = heroFields.get(world.player);
  return f ? spiritBoon(world, f, true).damage : 0;
}

/**
 * Heart of Wolverine's damage her gear raised (HOR-6161): what every summon but a Druid's beast (whose beastHit holds it)
 * takes on its physical hits, whatever her class, as D2's Wolverine Aura reaches every allied monster.
 */
function gearWolverine(world: Caster) {
  const f = heroFields.get(world.player);
  const worn = f && gearSpiritsOf(f).find(([kind]) => kind === 'heartOfWolverine');
  return worn ? gearSpiritBoon('heartOfWolverine', worn[1]).damage : 0;
}
useSummonWolverine(gearWolverine);

/** The hero's own Heart of Wolverine on her blows now, as keepBuffs laid it: what a Frost Grump's never stacks on (HOR-9101). */
function ownWolverine(world: World) {
  const f = heroFields.get(world.player);
  return f ? { damage: f.applied.weapon, crit: f.applied.heartCrit } : { damage: 0, crit: 0 };
}
useHeroWolverine(ownWolverine);

function beast(
  world: World,
  o: {
    group: string;
    unit: string;
    life: number;
    damage: number;
    /** Grizzly's damage on it (packBeast). */
    might?: number;
    speed: number;
    radius: number;
    attackRate: number;
    reach: number;
    lifetime?: number;
    hits?: number;
    strike?: MinionDef['strike'];
    sound?: string;
    /** The option it's raised under (MinionDef.mod, modKey). */
    mod: string | null;
  },
) {
  const stats = { life: o.life * beastBonus(world) * heartwood(world), damage: beastHit(world, o.damage, o.might) };
  const def: MinionDef = {
    group: o.group,
    mod: o.mod,
    anims: o.unit === 'poisonCreeper' ? vineLook(world, o.unit) : summonLook(world, o.unit),
    life: stats.life,
    damage: stats.damage,
    speed: o.speed,
    radius: o.radius,
    attackRate: o.attackRate,
    reach: o.reach,
    lifetime: o.lifetime,
    hits: o.hits,
    strike: o.strike,
    sound: o.sound === undefined ? o.unit : o.sound || undefined,
    // beastHit holds Heart of Wolverine's damage, his own or his gear's (HOR-6161).
    wolverine: true,
  };
  return { def, stats };
}

/**
 * Where a pack stands on D2's chain (Summon Spirit Wolf, Summon Dire Wolf, Summon Grizzly): with Dire Wolf's points
 * the three beasts take its life, with Grizzly's its damage. `boost` is the evolution's +skills (evolvedScale).
 */
export interface Chain {
  dire: boolean;
  grizzly: boolean;
  boost: number;
  /** An item's D2 level (HOR-5261): Dire Wolf's life and Grizzly's damage at it, not at a maxed one's 20. */
  d2?: number;
}

/**
 * A pack beast's life and blow at 20 points (monstats life `hp`, skills.txt blow `d2Damage`), with what the chain adds:
 * Dire Wolf's life on it, and Grizzly's damage (`might`), which beastHit adds to the spirit's.
 */
export function packBeast(world: World, hp: number, d2Damage: number, chain: Chain) {
  return {
    life: petLife(hp, petLevel(world)) * (1 + (chain.dire ? direLife(chain.d2 ?? 20) : 0)),
    damage: packBlow(d2Damage, chain),
    might: packMight(chain),
  };
}

/** Whether he holds skill `id` (World.held, as the cast goes). */
const holds = (world: World, id: string) => !!world.held?.some((s) => s.id === id);

/**
 * Where each evolution stands on the chain, at its level `l`. Cast, it is the most of the chain he holds (`world`):
 * D2's Grizzly gives the wolves its damage and Dire Wolf its life whichever of them he summons, so Summon Spirit Wolf
 * beside a Grizzly raises its wolves with both. Before, each card's cast set the pack to its own chain, and a Dire
 * Wolf's cast took the Grizzly's damage off the wolves until the Grizzly's next (HOR-2273).
 */
export function chainOf(step: 'spirit' | 'dire' | 'grizzly', l: number, world?: World): Chain {
  const grizzly = step === 'grizzly' || (!!world && holds(world, 'summonGrizzly'));
  const dire = grizzly || step === 'dire' || (!!world && holds(world, 'summonFenris'));
  return { dire, grizzly, boost: evolvedScale(STEP_SKILL[step], l) };
}
const STEP_SKILL = { spirit: 'summonSpiritWolf', dire: 'summonFenris', grizzly: 'summonGrizzly' } as const;

/** A pack beast's blow at 20 points (skills.txt blow `d2Damage`), grown with the evolution's +skills. */
function packBlow(d2Damage: number, chain: Chain) {
  return petDamage(d2Damage) * chain.boost;
}

/** Grizzly's damage on the pack's beasts (its ln12, damagepercent), when the chain has it. */
const packMight = (chain: Chain) => (chain.grizzly ? grizzlyMight(chain.d2 ?? 20) : 0);

/**
 * The ravens a wolf or the Grizzly keeps (raisePack): a maxed Raven's, their pecks grown by the pack skill's gear
 * +skills (its softScale, through power()) as a Raven's are, their count, pecks and life the card's (HOR-901, HOR-3915);
 * and gear's "+7 to Raven" raises their level (Ravenlore's, HOR-840), as D2's +Raven raises the ravens whatever else he
 * summons. It reached nothing once Raven had evolved.
 */
const packRavens = (world: World, l: number) => ravens(PACK_RAVEN_LEVEL + l - 1 + (world.player.skillLevels?.raven ?? 0));

const ravens = (level: number): Beast => ({
  group: 'raven',
  // Murder (HOR-2581): more, each weaker; Nightwing: one great raven pecking without end; Blinding: its pecks blind.
  cap: (world) => (option(world, 'raven') === 'murder' ? MURDER : option(world, 'raven') === 'nightwing' ? 1 : ravenCap(level)),
  make: (world) => {
    const mod = option(world, 'raven');
    return beast(world, {
      group: 'raven',
      mod: modKey(mod),
      unit: 'raven',
      life: petLife(RAVEN_HP, ravenLevel(world, level)) * (mod === 'nightwing' ? NIGHTWING_LIFE : 1),
      damage: ravenDamage(level) * (mod === 'murder' ? MURDER_SHARE : mod === 'nightwing' ? NIGHTWING : mod === 'blinding' ? BLINDING : 1),
      speed: 290,
      radius: 8,
      attackRate: RAVEN_ATTACK,
      reach: 6,
      ...(mod !== 'nightwing' && { hits: ravenHits(level) }),
      ...(mod === 'blinding' && {
        strike: (w: World, m: Minion, t: Enemy) => {
          damageEnemy(w, t, m.damage);
          t.attackCooldown = Math.max(t.attackCooldown, BLIND_TIME);
          t.skillCooldown = Math.max(t.skillCooldown, BLIND_TIME);
        },
      }),
    });
  },
});

const spiritWolves = (chain: Chain): Beast => ({
  group: 'spiritWolf',
  // Legion (HOR-2581): more, each weaker; Champion: two, each harder; Wild Pack (the Grizzly's): four more.
  cap: (world) =>
    (option(world, 'summonSpiritWolf') === 'legion' ? WOLF_LEGION : option(world, 'summonSpiritWolf') === 'champion' ? WOLF_CHAMPIONS : SPIRIT_WOLVES) +
    (chain.grizzly && option(world, 'summonGrizzly') === 'wildPack' ? WILD_SPIRITS : 0) -
    (chain.grizzly && option(world, 'summonGrizzly') === 'alpha' ? Infinity : 0),
  make: (world) => {
    const mod = option(world, 'summonSpiritWolf');
    const base = packBeast(world, SPIRIT_WOLF_HP, D2_SPIRIT_WOLF(20), chain);
    // Legion and Champion change the wolf, life and bite; Frost Wolves and Rabid Pack its bite alone.
    const life = mod === 'legion' ? WOLF_LEGION_SHARE : mod === 'champion' ? WOLF_CHAMPION : 1;
    const share = life * (mod === 'frostWolves' ? FROST_WOLVES : 1) * rabid(world, chain);
    return beast(world, {
      group: 'spiritWolf',
      mod: modKey(mod, rabidPack(world, chain) && 'rabidPack'),
      unit: 'spiritWolf',
      ...base,
      life: base.life * life,
      damage: base.damage * share,
      speed: 230,
      strike: packStrike(world, chain, wolfBite),
      radius: 12,
      attackRate: WOLF_ATTACK,
      reach: 8,
    });
  },
});

const direWolves = (chain: Chain): Beast => ({
  group: 'direWolf',
  // Legion (HOR-2581): more, each weaker; Fenris: one great wolf whose bites stun; Frenzied: faster, weaker bites.
  cap: (world) =>
    (option(world, 'summonFenris') === 'legion' ? DIRE_LEGION : option(world, 'summonFenris') === 'fenris' ? 1 : DIRE_WOLVES) +
    (chain.grizzly && option(world, 'summonGrizzly') === 'wildPack' ? WILD_DIRE : 0) -
    (chain.grizzly && option(world, 'summonGrizzly') === 'alpha' ? Infinity : 0),
  make: (world) => {
    const mod = option(world, 'summonFenris');
    const base = packBeast(world, DIRE_WOLF_HP, D2_DIRE_WOLF(20), chain);
    const share = (mod === 'legion' ? DIRE_LEGION_SHARE : mod === 'fenris' ? FENRIS : mod === 'frenzied' ? FRENZIED : 1) * rabid(world, chain);
    const bite = mod === 'fenris' ? (w: World, m: Minion, t: Enemy) => (wolfBite(w, m, t), stun(w, field(w), t, FENRIS_STUN)) : wolfBite;
    return beast(world, {
      group: 'direWolf',
      mod: modKey(mod, rabidPack(world, chain) && 'rabidPack'),
      unit: 'direWolf',
      ...base,
      life: base.life * (mod === 'fenris' ? FENRIS : 1),
      damage: base.damage * share,
      speed: 235,
      strike: packStrike(world, chain, bite),
      radius: 14,
      attackRate: WOLF_ATTACK * (mod === 'frenzied' ? FRENZIED_RATE : 1),
      reach: 8,
    });
  },
});

/** The Grizzly: one monster a swipe, as D2's. */
const grizzly = (chain: Chain): Beast => ({
  group: 'grizzly',
  // Wild Pack (HOR-2581): no grizzly; Alpha: harder, its swipe stunning.
  cap: (world) => (option(world, 'summonGrizzly') === 'wildPack' ? 0 : 1),
  make: (world) => {
    const mod = option(world, 'summonGrizzly');
    const alpha = mod === 'alpha';
    const base = packBeast(world, GRIZZLY_HP, D2_GRIZZLY(20), chain);
    const swipe = alpha ? (w: World, m: Minion, t: Enemy) => (grizzlySwipe(w, m, t), stun(w, field(w), t, ALPHA_STUN)) : grizzlySwipe;
    return beast(world, { group: 'grizzly', mod: modKey(mod), unit: 'grizzly', ...base, damage: base.damage * (alpha ? ALPHA : 1) * rabid(world, chain), speed: 175, strike: packStrike(world, chain, swipe), radius: 20, attackRate: GRIZZLY_ATTACK, reach: 10 });
  },
});

/** The Grizzly's Rabid Pack (HOR-2581): the pack's blows weaker, each poisoning and spreading as Rabies does. */
const rabidPack = (world: World, chain: Chain) => chain.grizzly && option(world, 'summonGrizzly') === 'rabidPack';
const rabid = (world: World, chain: Chain) => (rabidPack(world, chain) ? RABID_PACK : 1);
function packStrike(world: World, chain: Chain, strike: (w: World, m: Minion, t: Enemy) => void) {
  if (!rabidPack(world, chain)) return strike;
  return (w: World, m: Minion, t: Enemy) => {
    strike(w, m, t);
    if (!t.dead) bite(w, field(w), t, m.damage * RABID_POISON);
  };
}

// His beasts strike as his wereforms do (HOR-2273): a survivors sweep, where D2's blows stop at one monster, as his
// own claws' and paws' (sweep, bearPaw). One bite or swipe a monster held the pack to about its 14 bodies' attacks a
// second in kills however hard they hit (HOR-212's finding): the Summoner cleared 3-8 a second where the median build
// clears 20-42, and at twenty times the damage still under 9.
/** A wolf's bite, and CLEAVE of it through the monsters on that side of the wolf, as the werewolf's claws sweep. */
function wolfBite(world: World, m: Minion, target: Enemy) {
  damageEnemy(world, target, m.damage);
  const ax = target.x - m.x;
  const ay = target.y - m.y;
  const a = SimMath.hypot(ax, ay) || 1;
  for (const e of enemiesWithin(world, m.x, m.y, m.def.radius + REACH + 16)) {
    if (e === target) continue;
    const bx = e.x - m.x;
    const by = e.y - m.y;
    if ((ax * bx + ay * by) / (a * (SimMath.hypot(bx, by) || 1)) >= 0) damageEnemy(world, e, m.damage * CLEAVE);
  }
}

/** The Grizzly's swipe, splashing CLEAVE of it around its target, as the werebear's paw does. */
function grizzlySwipe(world: World, m: Minion, target: Enemy) {
  damageEnemy(world, target, m.damage);
  for (const e of enemiesWithin(world, target.x, target.y, BEAR_SPLASH)) if (e !== target) damageEnemy(world, e, m.damage * CLEAVE);
}

/** Poison Creeper (skills.txt Plague Poppy): a vine that creeps after monsters and poisons what it bites. */
const creepers = (level: number, cap = creeperCap(level), boost = 1): Beast => ({
  group: 'creeper',
  // Thicket (HOR-2581): more, each weaker; Strangler: one whose bite holds; Spores: a puff of poison on all near.
  cap: (world) => (option(world, 'plaguePoppy') === 'thicket' ? cap * THICKET : option(world, 'plaguePoppy') === 'strangler' ? 1 : cap),
  make: (world) => {
    const mod = option(world, 'plaguePoppy');
    const dps = creeperDps(world, level) * boost * (mod === 'thicket' ? THICKET_SHARE : mod === 'strangler' ? STRANGLER : mod === 'spores' ? SPORE_BITE : 1);
    return beast(world, {
      group: 'creeper',
      mod: modKey(mod),
      unit: 'poisonCreeper',
      life: creeperLife(world, level) * (mod === 'thicket' ? THICKET_SHARE : 1),
      damage: 4,
      speed: 95,
      radius: 10,
      attackRate: 1.1,
      reach: 16,
      sound: '',
      strike: (w, m, t) => {
        strike(w, t, m.damage);
        poison(w, t, dps, CREEPER_POISON_TIME);
        if (mod === 'strangler' && !t.dead) stun(w, field(w), t, STRANGLE_TIME);
        if (mod === 'spores') for (const e of nearestEnemies(w, SPORE_MOST, SPORE_REACH, t, new Set([t]))) poison(w, e, dps * SPORE_SHARE, CREEPER_POISON_TIME);
      },
    });
  },
});

// ——— Corpses, and the vines that eat them ———

const VINE_UNITS: Record<VineKind, string> = { carrion: 'carrionVine', solar: 'solarCreeper' };
/**
 * D2 draws none of his vines' own bodies: all three are monstats k9, whose sheets are empty, and states.txt vine_beast
 * hides the unit while its client draws these pods over it, by what it's doing (HOR-2645: our 1×1 sheets drew
 * nothing, and players read the creepers as missing).
 */
const VINE_PODS: Record<string, string> = { NU: 'vine beast neutral', WL: 'vine beast walk 1', A1: 'vine beast attack', DT: 'vine beast death' };
/** The pods' look, made once for the loaded art (keyed by its idle pod). */
const podLooks = new WeakMap<Anim, AnimSet>();
/** A vine's look (`unit`, classes.json): D2's pods (VINE_PODS), else its own sheets if they draw, else none (a placeholder). */
function vineLook(world: World, unit: string): AnimSet | null {
  // In a lockstep run by the manifests (HOR-7090): the pods where they were extracted, else its own sheets where they
  // draw, whatever art this machine has loaded yet; a vine rises and eats by them.
  if (lockstepTimed()) {
    const pods = missileLook(world, VINE_PODS);
    if (pods?.NU) return pods;
    const sheets = classManifestIn()?.[unit];
    return sheets && Object.values(sheets).some((info) => info.frameWidth > 1) ? summonLook(world, unit) : null;
  }
  const pods = world.art.missiles;
  const idle = pods[VINE_PODS.NU];
  if (idle) {
    let look = podLooks.get(idle);
    if (!look) podLooks.set(idle, (look = Object.fromEntries(Object.entries(VINE_PODS).flatMap(([mode, name]) => (pods[name] ? [[mode, pods[name]]] : [])))));
    return look;
  }
  const own = world.art.summons[unit];
  return own && Object.values(own).some((a) => (a?.frames[0]?.[0]?.width ?? 0) > 1) ? own : null;
}
/** Where each vine keeps between meals: before him, either side, clear of the spirit at his heel. */
const VINE_HEEL: Record<VineKind, { x: number; y: number }> = { carrion: { x: 52, y: 20 }, solar: { x: -44, y: 34 } };
/** Placeholder colours without the art: the Carrion Vine's dead brown, the Solar Creeper's gold. */
const VINE_TINT: Record<VineKind, number> = { carrion: 0x9a6a3a, solar: 0xe8c547 };
// Each vine sheet plays at its own rate (Anim.fps: the pods' missiles.txt AnimSpeed); these stand in for an extract
// without it. A look with no walk creeps on its idle.
const VINE_RISE_FPS = 25;
const VINE_IDLE_FPS = 12.5;

const counted = new WeakSet<Enemy>();

/**
 * Notes every monster slain this frame (before the game sweeps them away), and forgets bodies that have faded.
 */
function fallenOn(world: World, f: Field) {
  for (const e of world.enemies) {
    if (!e.dead || counted.has(e)) continue;
    counted.add(e);
    if (e.life > 0 || e.rank === 'breakable') continue;
    // One gear laid to rest (Slain Monsters Rest in Peace) leaves no corpse for his vines.
    if (e.restInPeace) continue;
    let body: Corpse | null = null;
    for (let i = world.corpses.length - 1; i >= 0 && i >= world.corpses.length - 40; i--) {
      const c = world.corpses[i];
      if (!c.dead && c.sprite.x === e.x && c.sprite.y === e.y) {
        body = c;
        break;
      }
    }
    f.fallen.push({ x: e.x, y: e.y, at: world.time, body });
  }
  for (const [e, r] of f.rabid) if (e.dead || world.time > r.until) f.rabid.delete(e);
  let kept = 0;
  for (const c of f.fallen) if (world.time - c.at < CORPSE_LIFE && (!c.body || fresh(c.body))) f.fallen[kept++] = c;
  f.fallen.length = kept;
}

/** Raises the vines of `kinds` he doesn't have yet, beside him, and brings those he has up to `level`; false if none rose. */
function raiseVines(world: World, kinds: VineKind[], level: number) {
  const f = field(world);
  const { player } = world;
  let raised = false;
  for (const kind of kinds) {
    const have = f.vines.find((v) => v.kind === kind);
    if (have) {
      have.level = level;
      continue;
    }
    const anims = vineLook(world, VINE_UNITS[kind]);
    const pose = anims?.S1 ?? anims?.NU ?? anims?.WL;
    const sprite = new Sprite(pose ? pose.frames[0][0] : world.art.projectiles.default);
    if (pose) sprite.anchor.set(pose.anchorX, pose.anchorY);
    else {
      sprite.anchor.set(0.5);
      sprite.scale.set(3);
      sprite.tint = VINE_TINT[kind];
    }
    world.layer.addChild(sprite);
    const x = player.x + VINE_HEEL[kind].x;
    const y = player.y + VINE_HEEL[kind].y;
    f.vines.push({ kind, level, x, y, mode: 'S1', modeTime: 0, facingX: player.x - x, facingY: player.y - y, meal: null, sprite });
    play(`${VINE_UNITS[kind]}.spawn`);
    raised = true;
  }
  return raised;
}

/** Squared distance from him. */
function fromHim(world: World, at: { x: number; y: number }) {
  return (at.x - world.player.x) ** 2 + (at.y - world.player.y) ** 2;
}

/** The fresh corpse nearest the vine, within his reach, that the other vine isn't going for. */
function pickMeal(world: World, f: Field, v: Vine) {
  // Stillness (HOR-2581): the Solar Creeper eats nothing.
  if (v.kind === 'solar' && option(world, 'vines') === 'stillness') return null;
  let best: Fallen | null = null;
  let bestD = Infinity;
  for (const c of f.fallen) {
    if (fromHim(world, c) > VINE_REACH ** 2) continue;
    if (f.vines.some((o) => o !== v && o.meal === c)) continue;
    const d = (c.x - v.x) ** 2 + (c.y - v.y) ** 2;
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** A meal eaten: the body is gone from the floor, and the vine's gift goes to him. */
function eat(world: World, f: Field, v: Vine) {
  const meal = v.meal;
  v.meal = null;
  setVineMode(v, 'NU');
  if (!meal) return;
  if (meal.body && !meal.body.dead) {
    meal.body.sprite.visible = false;
    meal.body.time = Infinity;
  }
  // Nor can a Fallen Shaman raise it now.
  for (const r of world.remains) {
    if (meal.body ? r.corpse === meal.body : r.at === meal.at && r.x === meal.x && r.y === meal.y) r.taken = true;
  }
  const { player } = world;
  const gift = vineGift(player, v.level);
  if (v.kind === 'carrion') {
    // Corpse Bloom (HOR-2581): poison bursts round the meal, the heal half; Nourish: his summons healed too; Hoard:
    // kept for when he's low.
    const mod = option(world, 'cycleOfLife');
    const heal = (CARRION_HEAL + CARRION_HEAL_SHARE * player.maxLife) * gift * (mod === 'corpseBloom' ? 0.5 : 1);
    if (mod === 'corpseBloom') for (const e of enemiesWithin(world, meal.x, meal.y, BLOOM_RADIUS)) poison(world, e, creeperDps(world, PACK_CREEPER_LEVEL), CREEPER_POISON_TIME);
    if (mod === 'nourish') for (const m of minionsOf(world)) m.life = Math.min(m.maxLife, m.life + CARRION_HEAL_SHARE * gift * m.maxLife);
    if (mod === 'hoard' && player.life >= HOARD_LIFE * player.maxLife) f.hoard = Math.min(HOARD_MOST, f.hoard + 1);
    else if (player.life > 0) player.life = Math.min(player.maxLife, player.life + heal);
    // The Paladin's healing overlay on him, so the meal reads.
    spawnMissile(world, 'healing', player.x, player.y, { follow: player });
  } else {
    // Sunburst (HOR-2581): fire bursts round the meal, half the haste; Long Day: longer, fewer.
    const mod = option(world, 'vines');
    if (mod === 'sunburst') dealAs(world, 'fire', () => damageArea(world, meal.x, meal.y, 60, 3 * creeperDps(world, PACK_CREEPER_LEVEL)));
    f.sun.stacks = Math.min(mod === 'longDay' ? LONG_DAY_STACKS : SOLAR_STACKS, f.sun.stacks + 1);
    f.sun.until = world.time + (mod === 'longDay' ? LONG_DAY_TIME : SOLAR_TIME);
    f.sun.haste = SOLAR_HASTE * gift * (mod === 'sunburst' ? 0.5 : 1);
  }
  play(`${VINE_UNITS[v.kind]}.attack`);
}

/** A vine's meal's worth at its level, with Spirit Keeper's share. */
function vineGift(player: Player, level: number) {
  return evolvedBoost(level) * (1 + SPIRIT_MASTERY * him(player).spirit);
}

/** What a Carrion Vine's meal heals at `level`, Spirit Keeper's share left out: life, and a share of his maximum. */
const carrionHeal = (level: number) => ({ life: +(CARRION_HEAL * evolvedBoost(level)).toFixed(1), share: +(CARRION_HEAL_SHARE * evolvedBoost(level) * 100).toFixed(1) });
/** A Solar Creeper's meal's haste at `level`, and all its stacks', Spirit Keeper's share left out: percents. */
const solarHaste = (level: number) => ({ meal: +(SOLAR_HASTE * evolvedBoost(level) * 100).toFixed(1), most: +(Math.min(SOLAR_MAX, SOLAR_STACKS * SOLAR_HASTE * evolvedBoost(level)) * 100).toFixed(1) });

function setVineMode(v: Vine, mode: VineMode) {
  v.mode = mode;
  v.modeTime = 0;
}

/** The mode a vine eats with: its attack (A1), else its cast (SC). */
function eatingAnim(anims: AnimSet | undefined) {
  return anims?.A1 ?? anims?.SC ?? anims?.NU;
}

/**
 * The vines creep to the fresh corpses near him and eat them (their A1), keeping before him between meals. They rise
 * out of the ground first (S1), and nothing hunts them: they aren't in the fight, as the spirits aren't.
 */
function vinesOn(world: World, f: Field, dt: number) {
  const { player } = world;
  // Hoard (HOR-2581): low, he takes every meal kept at once.
  if (f.hoard > 0 && player.life > 0 && player.life < HOARD_LIFE * player.maxLife) {
    const gift = vineGift(player, f.vines.find((v) => v.kind === 'carrion')?.level ?? 1);
    player.life = Math.min(player.maxLife, player.life + f.hoard * (CARRION_HEAL + CARRION_HEAL_SHARE * player.maxLife) * gift);
    f.hoard = 0;
  }
  // Stillness: a stack a second while he stands, none once he moves; each worth a meal's (vineGift).
  const solar = f.vines.find((v) => v.kind === 'solar');
  if (solar && option(world, 'vines') === 'stillness') {
    if (player.stillFor > 0) {
      f.still += dt;
      if (f.still >= 1) {
        f.still -= 1;
        f.sun.stacks = Math.min(SOLAR_STACKS, f.sun.stacks + 1);
        f.sun.until = world.time + SOLAR_TIME;
        f.sun.haste = SOLAR_HASTE * vineGift(player, solar.level);
      }
    } else {
      f.still = 0;
      f.sun.stacks = 0;
    }
  }
  for (const v of f.vines) {
    v.modeTime += dt;
    const anims = vineLook(world, VINE_UNITS[v.kind]) ?? undefined;
    const rise = anims?.S1?.fps ?? VINE_RISE_FPS;
    if (v.mode === 'S1' && anims?.S1 && v.modeTime < anims.S1.framesPerDirection / rise) {
      drawVine(v, anims.S1, rise, false);
      continue;
    }
    if (v.mode === 'A1') {
      if (v.modeTime < VINE_EAT) {
        const anim = eatingAnim(anims);
        drawVine(v, anim, anim ? anim.framesPerDirection / VINE_EAT : 0, false);
        continue;
      }
      eat(world, f, v);
    }
    // A corpse that faded, or that he has left far behind, is given up.
    if (v.meal && (!f.fallen.includes(v.meal) || fromHim(world, v.meal) > (VINE_REACH * 1.5) ** 2)) v.meal = null;
    v.meal ??= pickMeal(world, f, v);
    const goal = v.meal ?? { x: player.x + VINE_HEEL[v.kind].x, y: player.y + VINE_HEEL[v.kind].y };
    const dx = goal.x - v.x;
    const dy = goal.y - v.y;
    const d = SimMath.hypot(dx, dy);
    if (d > 1) {
      v.facingX = dx;
      v.facingY = dy;
    }
    if (v.meal && d <= VINE_BITE) {
      // It's this vine's now: off the floor list, so the other doesn't come for it.
      f.fallen.splice(f.fallen.indexOf(v.meal), 1);
      setVineMode(v, 'A1');
      drawVine(v, eatingAnim(anims), 0, false);
      continue;
    }
    if (d > 600) {
      v.x = goal.x;
      v.y = goal.y;
    } else if (d > 4) {
      const hurry = SimMath.hypot(player.x - v.x, player.y - v.y) > 160 ? 1.6 : 1;
      const step = Math.min(d, VINE_SPEED * hurry * dt);
      v.x += (dx / d) * step;
      v.y += (dy / d) * step;
    }
    const moving = d > 4 && d <= 600;
    if (moving && v.mode !== 'WL') setVineMode(v, 'WL');
    else if (!moving && v.mode !== 'NU') setVineMode(v, 'NU');
    const anim = moving ? (anims?.WL ?? anims?.NU) : (anims?.NU ?? anims?.WL);
    drawVine(v, anim, anim?.fps ?? VINE_IDLE_FPS);
  }
}

function drawVine(v: Vine, anim: Anim | undefined, fps: number, loop = true) {
  if (v.sprite.destroyed) return;
  v.sprite.position.set(v.x, v.y);
  v.sprite.zIndex = v.y;
  // VIDEO OPTIONS' SUMMONS (HOR-8666).
  v.sprite.alpha = summonOpacity();
  if (!anim) return;
  // One-direction sheets face every way.
  const direction = d2Direction(v.facingX, v.facingY, anim.directions) % anim.directions;
  v.sprite.texture = animFrame(anim, direction, v.modeTime, fps, loop);
  v.sprite.anchor.set(anim.anchorX, anim.anchorY);
}

// ——— Elemental helpers ———

/** D2's cast overlay (skills.txt castoverlay) on him. */
function castFire(world: World, overlay: 'druid_fire_cast_1' | 'druid_fire_cast_2') {
  const { player } = world;
  spawnMissile(world, overlay, player.x, player.y, { follow: player });
}

/** Firestorm's emitter: it runs along the ground leaving D2's small fires behind. */
function fireTrail(world: World, kind: string, x: number, y: number, angle: number, length: number, tick: number, radius = 15) {
  const life = length / FIRESTORM_SPEED;
  fire(world, kind, x, y, angle, FIRESTORM_SPEED, {
    damage: 0,
    life,
    radius: 0,
    missile: 'firestormmaker',
    onFly: (w, p) => {
      if (p.timer > 0) return;
      p.timer = FIRESTORM_GAP / FIRESTORM_SPEED;
      spawnZone(w, p.x, p.y, radius, tick, FLAME_LIFE, 'firestorm');
    },
  });
}

/** Turns a projectile toward the nearest monster, a little each frame, wobbling like D2's twisters. */
function wander(world: World, p: Projectile, dt: number, turn: number, wobble: number) {
  // The toughest of the monsters near it: twisters and tornadoes find a boss in a crowd.
  const t = toughest(nearestEnemies(world, 6, 260, p));
  const heading = SimMath.atan2(p.vy, p.vx);
  let by = (simRandom() - 0.5) * wobble * dt;
  if (t) {
    let want = angleTo(p, t) - heading;
    while (want > Math.PI) want -= Math.PI * 2;
    while (want < -Math.PI) want += Math.PI * 2;
    by += Math.max(-turn * dt, Math.min(turn * dt, want));
  }
  const c = SimMath.cos(by);
  const s = SimMath.sin(by);
  const vx = p.vx * c - p.vy * s;
  p.vy = p.vx * s + p.vy * c;
  p.vx = vx;
}

/**
 * D2's physical part of the Druid's fire spells (HOR-2842), as a share of the fire, dealt on top of it: skills.txt's
 * MinDam-MaxDam beside EMin-EMax at level 1. Molten Boulder's 6-12 and 6-12 and Volcano's 8-10 and 8-10 are half
 * physical, Armageddon's 4-16 beside 25-75 a fifth of its fire. So a fire immune takes them, as D2's does. The fire
 * stays what it was (the no-nerfs rule in docs/working.md).
 */
export const BOULDER_PHYSICAL = 1;
export const VOLCANO_PHYSICAL = 1;
export const ARMAGEDDON_PHYSICAL = 0.2;

/**
 * What one of those spells aims at: what its fire hurts, as before; with none of that in reach, what its physical part
 * hurts (a fire immune), so it still casts where every monster is immune to fire (HOR-2842).
 */
function aimFire<T>(world: World, find: () => T): T {
  const found = find();
  return (Array.isArray(found) ? found.length : found) ? found : dealAs(world, 'physical', find);
}

/** Deals `amount` as physical to each of `caught`, a fire spell's physical part (spellStrike: its crit, no gear events). */
function physicalPart(world: World, caught: Enemy[], amount: number) {
  if (amount > 0) dealAs(world, 'physical', () => caught.forEach((e) => spellStrike(world, e, amount)));
}

/** A burning rock thrown from a volcano onto (x, y): it bursts there after `fall`, its `physical` part on top. */
function lavaRock(world: World, fromX: number, fromY: number, x: number, y: number, fall: number, damage: number, radius: number, physical = 0) {
  const anim = world.art.missiles['volcano debris 2'];
  if (anim) spawnMissile(world, 'volcano debris 2', fromX, fromY, { vx: (x - fromX) / fall, vy: (y - fromY) / fall, duration: fall, z: y + 40 });
  schedule(world, fall, () => {
    spawnMissile(world, 'volcano explosion', x, y);
    spawnMissile(world, 'volcano small fire', x, y, { z: y - 30 });
    physicalPart(world, strikeArea(world, x, y, radius, damage), physical);
  });
}

function volcanoesOn(world: World, f: Field, dt: number) {
  for (const v of f.volcanoes) {
    if (world.time >= v.until) continue;
    v.rock -= dt;
    v.burn -= dt;
    while (v.rock <= 0) {
      v.rock += VOLCANO_ROCK;
      const a = simRandom() * Math.PI * 2;
      // Ash Field (HOR-2581): over twice the area; Caldera: close round it; Lava Flow: weaker rocks, burning ground.
      const r = v.mod === 'caldera' ? simRandom() * CALDERA_REACH : 20 + simRandom() * 110;
      const x = v.x + SimMath.cos(a) * r;
      const y = v.y + SimMath.sin(a) * r * 0.7;
      const lava = v.mod === 'lavaFlow';
      const share = lava ? LAVA_ROCK : v.mod === 'lavaBombs' ? LAVA_BOMB : v.mod === 'caldera' ? CALDERA : 1;
      lavaRock(world, v.x, v.y - 50, x, y, 0.45, v.damage * share, v.mod === 'lavaBombs' ? LAVA_BOMB_RADIUS : 36, v.damage * share * VOLCANO_PHYSICAL);
      if (lava) schedule(world, 0.45, () => spawnZone(world, x, y, 24, v.damage * LAVA * ZONE_TICK, 2, 'volcano small fire'));
    }
    if (v.burn <= 0) {
      v.burn = VOLCANO_BURN;
      damageArea(world, v.x, v.y, 45, v.damage * 0.5);
    }
  }
  f.volcanoes = f.volcanoes.filter((v) => v.until > world.time);
}

/** Armageddon: while it lasts, burning rocks fall on the monsters around him (D2's armageddon tail and rock). */
function armageddonOn(world: World, f: Field) {
  const a = f.armageddon;
  if (!a) return;
  if (world.time >= a.until) {
    f.armageddon = null;
    return;
  }
  const { player } = world;
  while (a.next <= world.time) {
    a.next += ARMAGEDDON_ROCK;
    const near = aimFire(world, () => nearestEnemies(world, 16, 330));
    // A third of the rocks find the toughest monster near him (an act boss), the rest fall where they may (Wrath,
    // HOR-2581: all of them on the toughest; Scorched Earth: none).
    const mod = option(world, 'armageddon');
    // Wrath: all of them on an elite or a boss, when one is near.
    const elite = mod === 'wrath' ? toughest(near) : null;
    const toughShare = elite && elite.rank !== 'normal' ? 1 : mod === 'scorchedEarth' ? 0 : 0.34;
    const t = simRandom() < toughShare ? toughest(near) : near[Math.floor(simRandom() * near.length)];
    const x = t ? t.x + (simRandom() - 0.5) * 20 : player.x + (simRandom() - 0.5) * 500;
    const y = t ? t.y + (simRandom() - 0.5) * 20 : player.y + (simRandom() - 0.5) * 340;
    const fall = 0.45;
    // From the upper right, as Lord of Destruction's fall (HOR-3206): along the tail's own slant, its rock low on its
    // frame's left and its flame trailing up and to the right, 52 across for 127 up (armageddon_fire.dcc).
    const fromY = y - 330;
    const fromX = x + (330 * 52) / 127;
    for (const name of ['armageddontail', 'armageddonrock']) {
      spawnMissile(world, name, fromX, fromY, { vx: (x - fromX) / fall, vy: (y - fromY) / fall, duration: fall, z: y + 60 });
    }
    const damage = a.damage * (mod === 'wrath' ? WRATH : mod === 'scorchedEarth' ? SCORCHED : 1);
    schedule(world, fall, () => {
      spawnMissile(world, 'armageddonexplosion', x, y);
      physicalPart(world, strikeArea(world, x, y, 45, damage), damage * ARMAGEDDON_PHYSICAL);
      if (mod === 'scorchedEarth' || simRandom() < 0.3) spawnZone(world, x, y, 16, damage * (mod === 'scorchedEarth' ? SCORCHED_FIRE : 0.05), 1.5, 'armageddonfire');
    });
  }
}

/**
 * Hurricane's storm as D2 1.14d's client draws it (HOR-4497): states.txt hurricane's cltactivefunc makes skills.txt
 * cltcalc1's 3 rounds of 3 pieces every frame, 225 a second, each cltmissilea, b or c at 1 in 3 (a swoosh, a rock, a
 * branch), on one of 8 points of a ring 7 subtiles round him, cltcalc2's 0 to 75 px up, steered round him
 * counterclockwise (missiles.txt pCltDoFunc 60) at their Vel for their Range: the swoosh 20 for 22 frames, the debris
 * 18 for 20. Here it made 17 a second, mostly swooshes, whose art is dark grey added over the floor: players saw none.
 */
const HURRICANE_PIECES = [
  { name: 'hurricaneswoosh', vel: 20, frames: 22 },
  { name: 'hurricanerock', vel: 18, frames: 20 },
  { name: 'hurricanetree', vel: 18, frames: 20 },
];
const HURRICANE_EVERY = 1 / (9 * D2_FPS);
const HURRICANE_LIFT = 75;
/** Px a second a missile of Vel 1 flies, the game's missile scale (sorceress.ts FIRE_BOLT_SPEED: Vel 20 is 420). */
const PX_PER_VEL = 21;
/** D2's ring: the 8 points 7 subtiles out, in subtiles along the floor's axes (16 px across and 8 down a subtile). */
const HURRICANE_RING = [[7, 0], [5, 5], [0, 7], [-5, 5], [-7, 0], [-5, -5], [0, -7], [5, -5]].map(([sx, sy]) => ({ x: (sx - sy) * 16, y: (sx + sy) * 8 }));

/** Hurricane: a storm around him, its swooshes, rocks and branches flying round; it freezes what it reaches. */
function hurricaneOn(world: World, f: Field, dt: number) {
  const h = f.hurricane;
  if (!h) return;
  if (world.time >= h.until) {
    f.hurricane = null;
    return;
  }
  const { player } = world;
  h.swirl -= dt;
  while (h.swirl <= 0) {
    h.swirl += HURRICANE_EVERY;
    const at = HURRICANE_RING[Math.floor(simRandom() * HURRICANE_RING.length)];
    const piece = HURRICANE_PIECES[Math.floor(simRandom() * HURRICANE_PIECES.length)];
    const orbit = { x: player.x, y: player.y, speed: piece.vel * PX_PER_VEL, lift: simRandom() * HURRICANE_LIFT };
    spawnMissile(world, piece.name, player.x + at.x, player.y + at.y, { duration: piece.frames / D2_FPS, orbit });
  }
  h.tick -= dt;
  if (h.tick > 0) return;
  // Gale Force (HOR-2581): wider, weaker; Eye Wall: tighter, harder; Squall: one great gust now and then, pushing out.
  const mod = option(world, 'hurricane');
  const squall = mod === 'squall';
  h.tick = squall ? SQUALL_EVERY : HURRICANE_TICK;
  const radius = mod === 'galeForce' ? GALE_FORCE_RADIUS : mod === 'eyeWall' ? EYE_WALL_RADIUS : HURRICANE_RADIUS;
  const damage = h.damage * (mod === 'galeForce' ? GALE_FORCE : mod === 'eyeWall' ? EYE_WALL : squall ? SQUALL_EVERY / HURRICANE_TICK : 1);
  for (const e of enemiesWithin(world, player.x, player.y, radius)) {
    strike(world, e, damage, 1.2);
    if (squall) knockBack(world, e, player, 50);
  }
}

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() (or the summon, the form's swing) hands it on, read by the skill and by its `damage` for
// the character screen alike.
const firestormHit = (w: Caster, l: number) => firestormTick(l) * power(w, 'fire');
const arcticHit = (w: Caster, l: number) => arcticDamage(l) * power(w, 'cold');
const eruptionHit = (w: Caster, l: number) => eruptionDamage(l) * power(w, 'fire');
const twisterHit = (w: Caster, l: number) => twisterDamage(l) * spellPower(w, 'physical');
/**
 * Molten Boulder's multiplier: its boulder is BOULDER times it, the fire it leaves BOULDER_FIRE a tick and its last burst
 * BOULDER_BURST. ×1.25 (HOR-2965: 95, 8 and 40), its bosses having taken 0.6 of the median skill's.
 */
export const BOULDER = 120;
export const BOULDER_FIRE = 10;
export const BOULDER_BURST = 50;
const boulderPower = (w: Caster, l: number) => power(w, 'fire') * evolvedScale('moltenBoulder', l);
const boulderHit = (w: Caster, l: number) => BOULDER * boulderPower(w, l);
/** A volcano's rock: 85, ×1.3 (HOR-2965: 65), as the fire Druid killed 0.7 of the median build's horde in Hell and Terror. */
const VOLCANO_DAMAGE = 85;
const volcanoHit = (w: Caster, l: number) => VOLCANO_DAMAGE * power(w, 'fire') * evolvedScale('volcano', l);
const armageddonHit = (w: Caster, l: number) => 90 * power(w, 'fire') * evolvedScale('armageddon', l);
const tornadoHit = (w: Caster, l: number) => TORNADO_DAMAGE * spellPower(w, 'physical') * evolvedScale('tornado', l);
const hurricaneHit = (w: Caster, l: number) => HURRICANE_GUST * power(w, 'cold') * evolvedScale('hurricane', l);
/**
 * A summoned beast's blow from its `blow`: Ravenlore, Heart of Wolverine (or Barbs) with him, his Strength and his
 * Energy's spell damage, as the Necromancer's summons take it (spellPower, HOR-5257: they took his Strength alone). `might`
 * is the chain's Summon Grizzly damage on it (packMight): D2's damagepercent, the stat Wolverine Aura's is too, so the
 * two add on the beast (skills.txt Summon Grizzly passivestat1, Summon Spirit Wolf passivestat3, Wolverine Aura
 * aurastat2). They multiplied, and a Grizzly with a maxed Heart of Wolverine took 2.5 times D2's share (HOR-2253).
 */
function beastHit(w: Caster, blow: number, might = 0) {
  return blow * beastBonus(w) * (1 + might + wolverine(w)) * spellPower(w, 'physical');
}
/** A pack beast's blow on the chain, with its Grizzly damage and the spirit's, as beastHit adds them. */
const packHit = (w: Caster, d2Damage: number, chain: Chain) => beastHit(w, packBlow(d2Damage, chain), packMight(chain));
/** A Poison Creeper's poison a second, at Poison Creeper's level `l`. */
const creeperDps = (w: Caster, l: number) => creeperPoison(l) * power(w, 'poison') * (1 + SPIRIT_MASTERY * him(w.player).spirit);
// His claws strike with D2's recipe (HOR-6337, weaponRecipe.ts): his weapon on one percentage sum, the werewolf's with no
// percentage of its own, the werebear's with its form's +55% and +8% a level, Fury's +100% and +17% a level, Maul's
// +20% a charge on the werebear's, each at its D2 level; the elements gear and Fire Claws add ride the claw's blow before
// the recipe, as today (WeaponPart.old). Shock Wave keeps today's model, its stomp and its paw: D2's stomp is no weapon
// blow, which HOR-5257 settles.
const at = (w: Caster, l: number, maxLevel: number) => d2SkillLevel(w, l, maxLevel);
const wolfHit = (w: Caster, l: number) => weaponHit(w, { percent: 0, old: wolfDamage(l) });
const bearHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(55, 8, at(w, l, SKILL_LEVELS)), old: bearDamage(l) });
const furyHit = (w: Caster, l: number) => casterPace(w.player, FURY_PACE) * weaponHit(w, { percent: lnShare(100, 17, at(w, l, 1)), old: FURY_DAMAGE * evolvedScale('fury', l) });
/** A Maul blow on `stacks` charges. */
const maulHit = (w: Caster, l: number, stacks: number) =>
  (w as Partial<Pick<World, 'source'>>).source === 'shockWave'
    ? (MAUL_DAMAGE + MAUL_CHARGE * stacks) * clawPower(w) * evolvedScale('maul', l)
    : weaponHit(w, { percent: lnShare(55, 8, at(w, l, 1)) + MAUL_PER_CHARGE * stacks, old: (MAUL_DAMAGE + MAUL_CHARGE * stacks) * evolvedScale('maul', l) });
/** Maul's +20% damage a charge (skills.txt Param3), in its sum with the werebear's. */
const MAUL_PER_CHARGE = 0.2;
/** A burning patch's ticks on a monster standing in it for `seconds` (effects.ts updateZones: one at once, then every ZONE_TICK). */
const ticks = (seconds: number) => Math.round(seconds / ZONE_TICK);
/** Fissure's bursts a cast, counted as its cast() schedules them. */
const ERUPTIONS = (() => {
  let n = 0;
  for (let t = 0; t < ERUPTION_TIME; t += ERUPTION_EVERY) n++;
  return n;
})();
/** A volcano's rocks: the first VOLCANO_FIRST after it rises, then one every VOLCANO_ROCK while it stands. */
const VOLCANO_ROCKS = Math.ceil((VOLCANO_TIME - VOLCANO_FIRST) / VOLCANO_ROCK);
/** A form's swings a second: its swing (Fury's flurry) at his Faster Cast Rate, as cast() times it. */
const swingsPerSecond = (w: Caster, swing: number) => 1 / (swing * castShare(w.player));

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what his options' own code reads ———

/** The option the hero has on for `skill`, if any. */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: Caster, skill: string) => castOption(world, skill);

/** Firestorm's Wildfire and Firewall. */
const WILDFIRE_TRAILS = 5;
const WILDFIRE = 0.7;
const FIREWALL = 1.65;
const FIREWALL_RADIUS = 30;
/** Arctic Blast's Frost Ring and Ice Lance; Dragon Breath's flame. */
const ICE_LANCE = 4.6;
const ICE_LANCE_STUN = 0.4;
const BREATH_FLAME = 0.05;
/** Fissure's Fault Line, Rift and Quake. */
const RIFT_REACH = 0.95;
const RIFT = 1.1;
const QUAKE_TIME = 3;
const QUAKE = 0.55;
/** Twister's Gale, Dust Devil and Cyclone. */
const GALE = 0.55;
const DUST_DEVIL = 3.7;
const DUST_DEVIL_STUN = 1;
/** Raven's, Poison Creeper's and the wolves' options: count, life and blow. */
const MURDER = 9;
const MURDER_SHARE = 0.58;
const NIGHTWING_LIFE = 3;
const NIGHTWING = 4.6;
const BLINDING = 0.97;
const BLIND_TIME = 2;
const THICKET = 1.5;
const THICKET_SHARE = 0.3;
const STRANGLER = 4.5;
const STRANGLE_TIME = 1;
const SPORE_REACH = 60;
const WOLF_LEGION = 9;
const WOLF_LEGION_SHARE = 0.62;
const WOLF_CHAMPIONS = 2;
const WOLF_CHAMPION = 2.5;
const DIRE_LEGION = 6;
const DIRE_LEGION_SHARE = 0.5;
const FENRIS = 3.4;
const FENRIS_STUN = 0.3;
const FRENZIED_RATE = 0.77;
const FRENZIED = 0.75;
const WILD_SPIRITS = 5;
const WILD_DIRE = 3;
const ALPHA = 2.5;
const ALPHA_STUN = 0.5;
const RABID_PACK = 0.8;
const RABID_POISON = 0.25;
/** Werewolf's Rend and Jugular; Werebear's Wide Swipe and Crushing; Thick Hide. */
const REND = 0.65;
const WIDE_SWIPE = 0.9;
const WIDE_SPLASH = 0.5;
const CRUSHING_STUN = 0.3;
const THICK_HIDE = 0.4;
const THICK_SWING = 1.25;
const STORM = 1.05;
const STORM_FURY = 0.82;
const FROST_WOLVES = 1.35;
const FIERCE = 2;
const FIERCE_CLAW = 1.2;
const FIERCE_SWEEP = 0.5;
const SPORE_MOST = 3;
const SPORE_SHARE = 0.03;
const SPORE_BITE = 0.85;
const WIDE_BLAST = 0.8;
const WIDE_BLAST_SHARDS = 7;
const SPREAD_REACH = Math.SQRT2;
const SPREAD_MORE = 1.75;
const LAVA_BOMB = 0.8;
const LAVA_BOMB_RADIUS = 50;
const CALDERA = 0.85;
const VORTEX = 0.62;
const VORTEX_PULL = 6;
const SCORCHED_FIRE = 0.08;
/** Molten Boulder's Avalanche, Magma Core and Rebound. */
const AVALANCHE_BOULDERS = 4;
const AVALANCHE = 0.6;
const MAGMA = 1.05;
const REBOUND = 0.52;
const REBOUND_AT = 0.7;
/** Volcano's Ash Field, Caldera and Lava Flow. */
const CALDERA_REACH = 80;
// Its rocks at 0.6 measured 0.84 of plain Volcano with the burning ground, at Hell and Terror 4 (HOR-3519).
const LAVA_ROCK = 0.75;
const LAVA = 0.32;
/** Armageddon's Scorched Earth and Wrath. */
const SCORCHED = 0.8;
const WRATH = 1.12;
/** Tornado's Maelstrom, Eye of the Storm and Firenado. */
const MAELSTROM = 0.6;
const MAELSTROM_PULL = 18;
const EYE = 0.05;
const EYE_EVERY = 0.4;
const FIRENADO_FLAME = 0.1;
/** Hurricane's Gale Force, Eye Wall and Squall. */
const GALE_FORCE_RADIUS = 240;
const GALE_FORCE = 0.9;
const EYE_WALL_RADIUS = 90;
const EYE_WALL = 1.2;
const SQUALL_EVERY = 2;
/** Fury's Rampage and Lacerate; Maul's Quake Paw and Grudge; Shock Wave's Earthquake and Tremor. */
const RAMPAGE = 0.9;
const RAMPAGE_MOST = 3;
const LACERATE = 0.85;
const LACERATE_STEP = 0.08;
const LACERATE_MOST = 5;
const QUAKE_PAW = 0.85;
const GRUDGE = 1.6;
const EARTHQUAKE_RADIUS = 300;
const EARTHQUAKE_EVERY = 3;
const EARTHQUAKE = 0.9;
const TREMOR_RADIUS = 95;
const TREMOR = 1.8;
const TREMOR_STUN = 2.5;
const MOLTEN = 1.42;
/** The spirits' and the vines' (judged by play). */
const DEEP_ROOTS_LIFE = 0.5;
const SAP = 0.02;
const PACK_HEART_SWARM = 15;
const HUNTER_HEART = 1.6;
const HUNTER_HEART_REST = 0.6;
const LONE_WOLF = 1.8;
const THORN_NOVA_EVERY = 2;
const THORN_NOVA_RADIUS = 120;
const VENGEANCE = 2.5;
const VENGEANCE_LIFE = 0.4;
// Half above 40% paid only if a quarter of the blows he took came below it; 0.8 breaks even at 12% (HOR-3519).
const VENGEANCE_REST = 0.8;
// Each of up to 6 takes three quarters: half (HOR-2581) never beat 3 at full on any crowd (HOR-3492).
const BRAMBLE = 0.75;
const BRAMBLE_MOST = 6;
const BLOOM_RADIUS = 70;
const HOARD_MOST = 5;
const HOARD_LIFE = 0.35;
const LONG_DAY_TIME = 15;
const LONG_DAY_STACKS = 3;

// ——— The class ———

export const druid = defineClass({
  id: 'druid',
  name: 'Druid',
  token: 'DZ',
  // A club and a buckler (classes.json's 1HS loadout), the way every Druid starts the game.
  weaponClass: '1HS',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  castTime: CAST_TIME,
  // His claws spill the Paladin's blood; stuns wear the Barbarian's stun overlay; the Carrion Vine's meals heal him under
  // the Paladin's healing overlay. No Druid skill names any of them.
  missiles: ['blood1', 'stun', 'healing'],
  units: [
    'werewolf',
    'werebear',
    'raven',
    'poisonCreeper',
    'carrionVine',
    'solarCreeper',
    'spiritWolf',
    'direWolf',
    'grizzly',
    'oakSage',
    'heartOfWolverine',
    'spiritOfBarbs',
  ],
  soundRules: {
    'firestorm.travel': { max: 2, duration: 1 },
    'moltenBoulder.travel': { max: 2, duration: 1.6 },
    'eruption.travel': { max: 1, duration: 1.6 },
    'volcano.travel': { max: 1, duration: 2 },
    'twister.travel': { max: 2, duration: 1.2 },
    'twister.hit': { max: 2, gap: 0.12 },
    'tornado.travel': { max: 2, duration: 1.6 },
    'tornado.hit': { max: 2, gap: 0.12 },
    'arcticBlast.travel': { max: 1, duration: 0.8 },
    'shockWave.travel': { max: 1, gap: 0.5 },
    'armageddon.cast': { max: 1, gap: 4 },
    'hurricane.cast': { max: 1, gap: 4 },
    'raven.attack': { max: 2, gap: 0.15 },
    'spiritWolf.attack': { max: 2, gap: 0.12 },
    'direWolf.attack': { max: 2, gap: 0.12 },
    'grizzly.attack': { max: 1, gap: 0.3 },
    'spiritWolf.hit': { max: 1, gap: 0.3 },
    'direWolf.hit': { max: 1, gap: 0.3 },
    'grizzly.hit': { max: 1, gap: 0.5 },
    'carrionVine.attack': { max: 1, gap: 0.4 },
    'solarCreeper.attack': { max: 1, gap: 0.4 },
  },

  update(world, dt) {
    const f = field(world);
    updateAfflictions(world, dt);
    updateMinions(world, dt);
    world.source = 'rabies';
    fallenOn(world, f);
    plague(world, f);
    world.source = 'vines';
    vinesOn(world, f, dt);
    lookOn(world, f);
    keepGearSpirits(world, f);
    keepBuffs(world, f);
    world.source = 'spirit';
    spiritOn(world, f, dt);
    // His storms are their skills' element (skills.txt EType): fire, fire and cold (HOR-1029).
    world.source = 'volcano';
    dealAs(world, 'fire', () => volcanoesOn(world, f, dt));
    world.source = 'armageddon';
    dealAs(world, 'fire', () => armageddonOn(world, f));
    world.source = 'hurricane';
    dealAs(world, 'cold', () => hurricaneOn(world, f, dt));
    world.source = 'druid upkeep';
    holdStunned(world, f, dt);
    drawOverlays(world, f, dt);
  },
  // A restored hero has Spirit of Barbs hooked as he's restored, as his field makes it (HOR-385).
  setUp: (world) => void field(world),
  // His forms' and spirit's shares of his life taken again now (Kit.keepLife, HOR-6244), where his field is up: those
  // alone, as the rest of his upkeep's buffs (Fire Claws' fire, a form's guard) wait for his next frame, which in the
  // camp never comes.
  keepLife(world) {
    const f = fields.get(world);
    if (f) lendHisLife(world, f);
  },
  // His vines' and creepers' pods while one is on the field, falling ones too, whatever the build holds (HOR-2988).
  drawing: (world) => ((fields.get(world)?.vines.length ?? 0) > 0 || minionsOf(world, 'creeper', true).length > 0 ? Object.values(VINE_PODS) : []),
  // Another class's hero took off the gear whose charges raised his spirit (Nature's Peace's Oak Sage): it goes, and
  // its life with it, where it stood frozen at her heel lending its life for the rest of the run (HOR-870). A form the
  // gear cast goes with it, its look and buffs (Wolfhowl's Werewolf, HOR-4997).
  putAway(world) {
    const f = field(world);
    f.spirit?.sprite?.destroy();
    f.spirit = null;
    f.gearSpirits = {};
    lookOn(world, f);
    keepBuffs(world, f);
  },

  skills: {
    // ——— Elemental ———

    // D2's firestormmaker runs out in three trails, leaving its small fires burning on the ground.
    firestorm: {
      name: 'Firestorm',
      element: 'fire',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'moltenBoulder', perLevel: 23 }, { from: 'eruption', perLevel: 23 }],
      evolution: { passive: 'cycloneArmor', into: 'moltenBoulder' },
      cooldown: decay(1.5, 0.93),
      describe: (l, c = l) =>
        `${FIRESTORM_TRAILS} fire trails run ${Math.round(firestormLength(c))} yards at monsters, burning ${firestormTick(l).toFixed(1)} damage 4 times a second.`,
      // A monster standing in one of its flames, burning the FLAME_LIFE it lasts; the other flames it stands in come on top.
      damage: (w, l) => ({ min: firestormHit(w, l), hits: ticks(FLAME_LIFE), per: 'a quarter second in a flame' }),
      cast(world, l) {
        const [target] = nearestEnemies(world, 1, firestormLength(l) + 60);
        if (!target) return false;
        const { player } = world;
        const tick = firestormHit(world, l);
        castFire(world, 'druid_fire_cast_1');
        // Wildfire (HOR-2581): a ring of trails, each weaker; Firewall: one wide, hot trail at the toughest.
        const mod = option(world, 'firestorm');
        if (mod === 'firewall') {
          const t = toughestOf(nearestEnemies(world, 60, firestormLength(l) + 60)) ?? target;
          fireTrail(world, 'firestorm', player.x, player.y, angleTo(player, t), firestormLength(l), tick * FIREWALL, FIREWALL_RADIUS);
          return true;
        }
        const aim = angleTo(player, target);
        const trails = mod === 'wildfire' ? WILDFIRE_TRAILS : FIRESTORM_TRAILS;
        for (let i = 0; i < trails; i++) {
          const angle = aim + (i - (trails - 1) / 2) * (mod === 'wildfire' ? 0.28 : 0.2);
          fireTrail(world, 'firestorm', player.x, player.y, angle, firestormLength(l), tick * (mod === 'wildfire' ? WILDFIRE : 1));
        }
        return true;
      },
    },
    // Skills.txt's Arctic Blast: a sequence breathing D2's arcticblast ice in a fan before him.
    arcticBlast: {
      name: 'Arctic Blast',
      element: 'cold',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'hurricane', perLevel: 15 }, { from: 'cycloneArmor', perLevel: 15 }],
      cooldown: decay(1.4, 0.93),
      describe: (l) => `Two jets of ice blast in a fan before you, each shard dealing ${arcticDamage(l).toFixed(0)} damage and chilling.`,
      // fire(): two waves of ARCTIC_SHARDS shards, each piercing all it passes, each hit can crit.
      damage: (w, l) => ({ min: arcticHit(w, l), hits: 2 * ARCTIC_SHARDS, per: 'a shard', crits: true }),
      cast(world, l) {
        const [target] = nearestEnemies(world, 1, 170);
        if (!target) return false;
        const { player } = world;
        const aim = angleTo(player, target);
        const damage = arcticHit(world, l);
        // Frost Ring (HOR-2581): all round him, each weaker; Ice Lance: one lance a wave, further, stunning; Dragon
        // Breath: half fire, a flame where each ends.
        const mod = option(world, 'arcticBlast');
        const f = field(world);
        for (const [wave, missile] of ['arcticblast1', 'arcticblast2'].entries()) {
          schedule(world, wave * 0.14, () => {
            if (mod === 'iceLance') {
              fire(world, 'arcticBlast', player.x, player.y, aim, 300, { damage: damage * ICE_LANCE, life: 1, radius: 16, pierce: 99, chill: ARCTIC_CHILL, missile, onHit: (w, _p, e) => stun(w, f, e, ICE_LANCE_STUN) });
              return;
            }
            const wide = mod === 'wideBlast';
            const n = wide ? WIDE_BLAST_SHARDS : ARCTIC_SHARDS;
            for (let i = 0; i < n; i++) {
              const angle = aim + (i / (n - 1) - 0.5) * (wide ? 1.6 : 0.8);
              fire(world, 'arcticBlast', player.x, player.y, angle, 300, {
                damage: damage * (wide ? WIDE_BLAST : 1),
                life: 0.5,
                radius: 14,
                pierce: 99,
                chill: ARCTIC_CHILL,
                missile,
                ...(mod === 'dragonBreath' && { onExpire: (w: World, p: Projectile) => dealAs(w, 'fire', () => spawnZone(w, p.x, p.y, 16, damage * BREATH_FLAME, 1.2, 'firestorm')) }),
              });
            }
          });
        }
        return true;
      },
    },
    // Skills.txt's Eruption: the ground splits under the thickest pack near him, D2's cracks and smoke bursting up.
    eruption: {
      name: 'Fissure',
      element: 'fire',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'firestorm', perLevel: 12 }, { from: 'volcano', perLevel: 12 }],
      evolution: { passive: 'fcr', into: 'volcano' },
      cooldown: decay(3.2, 0.93),
      describe: (l, c = l) =>
        `Vents erupt under the nearest pack for ${ERUPTION_TIME}s across ${Math.round(eruptionRadius(c))} yards, each burst dealing ${eruptionDamage(l)} damage.`,
      // strikeArea(): its bursts, each at a random spot under the pack and on all it catches there, can crit.
      damage: (w, l) => ({ min: eruptionHit(w, l), hits: ERUPTIONS, per: 'a burst', crits: true }),
      cast(world, l) {
        // Rift (HOR-2581): tighter, on the toughest; Fault Line: along a crack from him through the pack; Quake: round
        // him as he goes, longer, each weaker.
        const mod = option(world, 'eruption');
        const rift = mod === 'rift' ? toughestOf(nearestEnemies(world, 60, TARGET_RANGE)) : null;
        const centre = rift ?? crowdCentre(world, eruptionRadius(l));
        if (!centre) return false;
        const { x, y } = centre;
        const radius = eruptionRadius(l) * (rift ? RIFT_REACH : 1);
        const damage = eruptionHit(world, l) * (mod === 'quake' ? QUAKE : rift ? RIFT : 1);
        castFire(world, 'druid_fire_cast_2');
        for (let t = 0; t < (mod === 'quake' ? QUAKE_TIME : ERUPTION_TIME); t += ERUPTION_EVERY / (mod === 'wideFissure' ? SPREAD_MORE : 1)) {
          schedule(world, t, () => {
            const a = simRandom() * Math.PI * 2;
            const r = Math.sqrt(simRandom()) * radius;
            let ex = x + SimMath.cos(a) * r;
            let ey = y + SimMath.sin(a) * r * 0.7;
            if (mod === 'quake') {
              ex = world.player.x + SimMath.cos(a) * r;
              ey = world.player.y + SimMath.sin(a) * r * 0.7;
            } else if (mod === 'wideFissure') {
              ex = x + SimMath.cos(a) * r * SPREAD_REACH;
              ey = y + SimMath.sin(a) * r * 0.7 * SPREAD_REACH;
            }
            spawnMissile(world, 'erruption crack 1', ex, ey, { direction: Math.floor(cosmeticRandom() * 4), duration: 0.9, z: ey - 20 });
            spawnMissile(world, 'erruption smoke 1', ex, ey, { duration: 0.9 });
            strikeArea(world, ex, ey, 28, damage);
          });
        }
        return true;
      },
    },
    // Whirlwinds (D2's twister) that wander toward monsters, hurting and stunning what they pass through.
    twister: {
      name: 'Twister',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'tornado', perLevel: 10 }, { from: 'hurricane', perLevel: 10 }],
      evolution: { passive: 'frw', into: 'tornado' },
      cooldown: decay(1.6, 0.93),
      describe: (l, c = l) => `${plural(twisterCount(c), 'twister')} seek monsters, dealing ${twisterDamage(l)} damage to each they pass and stunning it.`,
      // fire(): a hit a twister; the other monsters it passes through come on top.
      damage: (w, l) => ({ min: twisterHit(w, l), hits: twisterCount(l), per: 'a twister', crits: true }),
      cast(world, l) {
        const [target] = nearestEnemies(world, 1, TARGET_RANGE);
        if (!target) return false;
        const { player } = world;
        const f = field(world);
        const aim = angleTo(player, target);
        // Gale (HOR-2581): more, faster, weaker, no stun; Dust Devil: one great one; Cyclone: round him a while.
        const mod = option(world, 'twister');
        const n = mod === 'dustDevil' ? 1 : twisterCount(l) * (mod === 'gale' ? 2 : 1);
        const damage = twisterHit(world, l) * (mod === 'gale' ? GALE : mod === 'dustDevil' ? DUST_DEVIL : mod === 'vortex' ? VORTEX : 1);
        const stunFor = mod === 'gale' || mod === 'vortex' ? 0 : mod === 'dustDevil' ? DUST_DEVIL_STUN : TWISTER_STUN;
        for (let i = 0; i < n; i++) {
          const angle = aim + (i - (n - 1) / 2) * 0.3;
          fire(world, 'twister', player.x, player.y, angle, mod === 'gale' ? 250 : 190, {
            damage,
            life: 1.8,
            radius: mod === 'dustDevil' ? 22 : 14,
            pierce: 99,
            missile: 'twister',
            onFly: (w, p, dt) => wander(w, p, dt, 2, 6),
            onHit: (w, p, e) => {
              if (stunFor) stun(w, f, e, stunFor);
              // Vortex: what it passes is drawn toward it.
              if (mod === 'vortex') for (const o of enemiesWithin(w, p.x, p.y, 50)) pull(w, o, p, VORTEX_PULL);
            },
          });
        }
        return true;
      },
    },

    // ——— Summoning ———

    // Ravens (D2's druidhawk) that fly at monsters and peck them, so many times each.
    raven: {
      name: 'Raven',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'ravenlore', into: 'summonSpiritWolf', keeps: true },
      cooldown: decay(1.8, 0.94),
      describe: (l, c = l) =>
        `${upTo(ravenCap(c), 'raven')} ${agree(ravenCap(c), 'pecks', 'peck')} at monsters ${ravenHits(c)} times each, for ${Math.round(ravenDamage(l))} damage.`,
      // A cast raises a raven, which pecks ravenHits times and goes; a second, the flock it keeps up pecks once each
      // RAVEN_ATTACK (minions.ts: plain blows, no crits).
      damage: (w, l) => ({ min: beastHit(w, ravenDamage(l)), hits: ravenHits(l), per: "a raven's peck", rate: ravenCap(l) / RAVEN_ATTACK }),
      cast: (world, l) => raisePack(world, [ravens(l)]),
    },
    plaguePoppy: {
      name: 'Poison Creeper',
      element: 'poison',
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'replenish', into: 'cycleOfLife', keeps: true },
      cooldown: decay(4, 0.94),
      describe: (l, c = l) =>
        `${upTo(creeperCap(c), 'creeper')} ${agree(creeperCap(c), 'crawls', 'crawl')} after monsters, each bite poisoning ${Math.round(creeperPoison(l) * CREEPER_POISON_TIME)} over ${CREEPER_POISON_TIME}s.`,
      // A second of a bite's poison on a monster. Each bite (every 1.1 s) renews its CREEPER_POISON_TIME, and poison
      // doesn't stack, so a second each creeper's monster takes a second of it. The bites' token 4 damage comes on top.
      damage: (w, l) => ({ min: creeperDps(w, l), hits: CREEPER_POISON_TIME, per: "a second of a bite's poison", rate: creeperCap(l) }),
      cast: (world, l) => raisePack(world, [creepers(l)]),
    },
    // D2's totem spirits follow him; Oak Sage gives maximum life.
    oakSage: {
      name: 'Oak Sage',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'spiritKeeper', into: 'heartOfWolverine', keeps: true },
      cooldown: () => 1,
      describe: (l) => `The Oak Sage follows you, adding ${Math.round(oakLife(l) * 100)}% maximum life.`,
      gearDescribe: (d2) => `The Oak Sage follows you, adding ${Math.round(gearSpiritBoon('oakSage', d2).life * 100)}% maximum life.`,
      // No damage: its boon is life.
      cast: (world, l) => summonSpirit(world, 'oakSage', l),
    },

    // ——— Shape Shifting ———

    // Skills.txt's Wearwolf: he turns into the werewolf for a while; then the skill is his claws.
    wearwolf: {
      growth: wolfDamage,
      name: 'Werewolf',
      element: 'physical',
      tree: 2,
      maxLevel: 8,
      evolution: { passive: 'feralRage', into: 'fury', keeps: true },
      cooldown: (l) => wolfSwing(l),
      describe: (l, c = l) =>
        `A werewolf with +${FORMS.wolf.life * 100}% life, you claw with your weapon's damage every ${wolfSwing(c).toFixed(2)}s, +${Math.round(formCrit('wearwolf', c) * 100)}% Critical Strike.`,
      // strike(): a blow at its target (the CLEAVE share it sweeps through those beside it comes on top), a swing each
      // wolfSwing at his Faster Cast Rate.
      damage: (w, l) => ({ min: wolfHit(w, l), per: 'a claw', crits: true, rate: swingsPerSecond(w, wolfSwing(l)) }),
      cast: (world, l) => wereform(world, l, 'wolf', wolfClaws),
    },
    // Skills.txt's Wearbear: the werebear, slower but hard to hurt, with heavy paws that splash.
    wearbear: {
      growth: bearDamage,
      name: 'Werebear',
      element: 'physical',
      tree: 2,
      maxLevel: 8,
      evolution: { passive: 'shapeShifting', into: 'maul', keeps: true },
      cooldown: () => bearSwing(current),
      describe: (l) =>
        `A werebear with +${FORMS.bear.life * 100}% life and +${ln(25, 6, d2Level(l, BEAR_LEVELS))}% Defense, striking for ${weaponBonus(cardShare(55, 8, l, SKILL_LEVELS))} weapon damage and splashing it.`,
      // strike(): a blow at its target (the CLEAVE share it splashes round it comes on top), one each BEAR_SWING.
      damage: (w, l) => ({ min: bearHit(w, l), per: 'a paw', crits: true, rate: swingsPerSecond(w, BEAR_SWING) }),
      cast: (world, l) => wereform(world, l, 'bear', (w, f) => bearPawOf(w, f, bearHit(w, l))),
    },

    // ——— Evolutions: one level, replace their base skill when a chest evolves it ———

    // D2's Molten Boulder: boulders that roll through everything, knocking it aside and leaving fire behind.
    moltenBoulder: {
      name: 'Molten Boulder',
      element: 'fire',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'firestorm', perLevel: 8 }, { from: 'volcano', perLevel: 10 }],
      evolved: true,
      cooldown: () => 1.3,
      describe: () => `2 molten boulders knock back all in their path for ${BOULDER} damage, leaving fire.`,
      // An item's at its D2 level (HOR-5261, gearSkills.ts castAt): Stone's 16.
      gearDescribe: (d2) => `2 molten boulders knock back all in their path for ${Math.round(BOULDER * d2LevelScale('moltenBoulder', d2))} damage, leaving fire.`,
      // fire(): a hit a boulder, its fire; its physical part (BOULDER_PHYSICAL), the fire it leaves and its burst where
      // it stops come on top.
      damage: (w, l) => ({ min: boulderHit(w, l), hits: 2, per: 'a boulder', crits: true }),
      cast(world, l) {
        const near = aimFire(world, () => nearestEnemies(world, 8, TARGET_RANGE));
        const first = toughest(near);
        const targets = first ? [first, ...near.filter((e) => e !== first)] : [];
        if (!targets.length) return false;
        const { player } = world;
        const p = boulderPower(world, l);
        castFire(world, 'druid_fire_cast_1');
        // Avalanche (HOR-2581): more, smaller, no burst; Magma Core: one huge slow one, a wider burst; Rebound: back
        // to him, no burst.
        const mod = option(world, 'moltenBoulder');
        const magma = mod === 'magmaCore';
        const aims =
          mod === 'avalanche'
            ? Array.from({ length: AVALANCHE_BOULDERS }, (_, i) => angleTo(player, targets[0]) + (i - (AVALANCHE_BOULDERS - 1) / 2) * 0.25)
            : (magma ? [targets[0]] : [targets[0], targets[1] ?? targets[0]]).map((t, i) => angleTo(player, t) + (i ? 0.25 : 0));
        const share = mod === 'avalanche' ? AVALANCHE : magma ? MAGMA : mod === 'rebound' ? REBOUND : 1;
        const hit = boulderHit(world, l) * share;
        for (const angle of aims) {
          const emerge = world.art.missiles.moltenboulderemerge;
          if (emerge) spawnMissile(world, 'moltenboulderemerge', player.x, player.y, { direction: missileDirection(SimMath.cos(angle), SimMath.sin(angle), emerge.directions) });
          let back = false;
          fire(world, 'moltenBoulder', player.x, player.y, angle, magma ? 115 : 230, {
            damage: hit,
            life: magma ? 3.4 : 1.7,
            radius: magma ? 36 : mod === 'avalanche' ? 12 : 18,
            pierce: 99,
            missile: 'moltenboulder',
            onFly: (w, b) => {
              if (mod === 'rebound' && !back && b.age >= REBOUND_AT) {
                back = true;
                b.vx = -b.vx;
                b.vy = -b.vy;
                b.hits.clear();
                b.life = Math.min(b.life, REBOUND_AT);
              }
              if (b.timer > 0) return;
              b.timer = 30 / 230;
              spawnZone(w, b.x, b.y, 16, BOULDER_FIRE * p * share, 2, 'moltenboulderfirepath');
            },
            onHit: (w, b, e) => {
              // Its physical part, as it strikes (HOR-2842); fire() dealt its fire.
              physicalPart(w, [e], hit * BOULDER_PHYSICAL);
              knockBack(w, e, b, 28);
            },
            onExpire: (w, b) => {
              if (mod === 'avalanche' || mod === 'rebound') return;
              const rocks = w.art.missiles['moltenboulder-flyingrocks'];
              for (let k = 0; rocks && k < 8; k++) {
                const a = (k / 8) * Math.PI * 2;
                spawnMissile(w, 'moltenboulder-flyingrocks', b.x, b.y, { direction: k % rocks.directions, vx: SimMath.cos(a) * 140, vy: SimMath.sin(a) * 90, duration: 0.5 });
              }
              strikeArea(w, b.x, b.y, magma ? 120 : 60, BOULDER_BURST * p * share);
            },
          });
        }
        return true;
      },
    },
    // D2's Volcano: it rises under the thickest pack and throws burning rocks around it for a while.
    volcano: {
      name: 'Volcano',
      element: 'fire',
      tree: 3,
      maxLevel: 1,
      synergies: [
        { from: 'eruption', perLevel: 12 },
        { from: 'moltenBoulder', perLevel: 12 },
        { from: 'armageddon', perLevel: 12 },
      ],
      evolved: true,
      evolution: { passive: 'fireClaws', into: 'armageddon' },
      cooldown: () => 3,
      describe: () => `A volcano rises under the nearest pack for ${VOLCANO_TIME}s, raining rocks of ${VOLCANO_DAMAGE} damage each.`,
      // An item's at its D2 level (HOR-5261, gearSkills.ts castAt): Earth Shifter's 14.
      gearDescribe: (d2) => `A volcano rises under the nearest pack for ${VOLCANO_TIME}s, raining rocks of ${Math.round(VOLCANO_DAMAGE * d2LevelScale('volcano', d2))} damage each.`,
      // strikeArea(): its rocks, each at a random spot round it and on all it catches there; its core's half-blows come
      // on top. No more than MAX_VOLCANOES throw at once.
      damage: (w, l) => ({ min: volcanoHit(w, l), hits: VOLCANO_ROCKS, per: 'a rock', crits: true, most: MAX_VOLCANOES / VOLCANO_ROCK }),
      cast(world, l) {
        const f = field(world);
        // Caldera (HOR-2581): under the toughest, its rocks close round it.
        const mod = option(world, 'volcano');
        const centre = aimFire(world, () => (mod === 'caldera' ? toughestOf(nearestEnemies(world, 60, TARGET_RANGE)) : null) ?? crowdCentre(world, 110));
        if (!centre || f.volcanoes.length >= MAX_VOLCANOES) return false;
        const { x, y } = centre;
        castFire(world, 'druid_fire_cast_2');
        spawnMissile(world, 'volcano', x, y, { duration: VOLCANO_TIME, z: y - 10 });
        spawnMissile(world, 'volcano overlay fire', x, y, { duration: VOLCANO_TIME });
        f.volcanoes.push({ x, y, until: world.time + VOLCANO_TIME, rock: VOLCANO_FIRST, burn: VOLCANO_BURN, damage: volcanoHit(world, l), ...(mod && { mod }) });
        return true;
      },
    },
    // D2's Armageddon: a rain of burning rocks on the monsters around him while it lasts, renewed as it ends.
    armageddon: {
      name: 'Armageddon',
      element: 'fire',
      tree: 3,
      maxLevel: 1,
      synergies: [
        { from: 'firestorm', perLevel: 14 },
        { from: 'moltenBoulder', perLevel: 14 },
        { from: 'volcano', perLevel: 14 },
      ],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and Blizzard's do (HOR-392, HOR-1227): the top of the fire tree.
      d2Synergies: true,
      cooldown: () => ARMAGEDDON_TIME - 1,
      describe: () => `For ${ARMAGEDDON_TIME}s burning rocks rain around you, on the toughest most, each dealing 90 damage.`,
      // strikeArea(): a rock every ARMAGEDDON_ROCK while it lasts, each on a monster near him and all it catches; the
      // fires some leave come on top. Recast before it ends, it goes on at its own pace.
      damage: (w, l) => ({ min: armageddonHit(w, l), hits: Math.round(ARMAGEDDON_TIME / ARMAGEDDON_ROCK), per: 'a rock', crits: true, rate: 1 / ARMAGEDDON_ROCK }),
      cast(world, l) {
        const f = field(world);
        if (!aimFire(world, () => nearestEnemies(world, 1, 360)).length) return false;
        castFire(world, 'druid_fire_cast_2');
        f.armageddon = { until: world.time + ARMAGEDDON_TIME, next: f.armageddon?.next ?? world.time, damage: armageddonHit(world, l) };
        return true;
      },
    },
    // D2's Tornado: bigger whirlwinds that wander through the horde, hurting and stunning.
    tornado: {
      name: 'Tornado',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      synergies: [
        { from: 'cycloneArmor', perLevel: 9 },
        { from: 'twister', perLevel: 9 },
        { from: 'hurricane', perLevel: 9 },
      ],
      evolved: true,
      evolution: { passive: 'cycloneArmor', into: 'hurricane' },
      cooldown: () => 1.2,
      describe: () => `3 tornadoes wander the monsters, dealing ${TORNADO_DAMAGE} damage to each they pass and stunning it.`,
      // fire(): a hit a tornado; the other monsters it passes through come on top.
      damage: (w, l) => ({ min: tornadoHit(w, l), hits: 3, per: 'a tornado', crits: true }),
      cast(world, l) {
        const [target] = nearestEnemies(world, 1, TARGET_RANGE);
        if (!target) return false;
        const { player } = world;
        const f = field(world);
        const aim = angleTo(player, target);
        // Maelstrom (HOR-2581): it draws them in instead of stunning; Eye of the Storm: one on an elite or a boss stays,
        // striking; Firenado: half fire, flames behind.
        const mod = option(world, 'tornado');
        const damage = tornadoHit(world, l) * (mod === 'maelstrom' ? MAELSTROM : 1);
        for (let i = 0; i < 3; i++) {
          let held: Enemy | null = null;
          let next = 0;
          fire(world, 'tornado', player.x, player.y, aim + (i - 1) * 0.45, 165, {
            damage,
            life: 2.4,
            radius: 22,
            pierce: 99,
            missile: 'tornado',
            onFly: (w, p, dt) => {
              if (held && !held.dead) {
                p.x = held.x;
                p.y = held.y;
                p.vx *= 0.9;
                p.vy *= 0.9;
                if ((next -= dt) <= 0) {
                  next = EYE_EVERY;
                  damageEnemy(w, held, damage * EYE);
                }
                return;
              }
              wander(w, p, dt, 1.5, 14);
              if (mod === 'firenado' && p.timer <= 0) {
                p.timer = 0.15;
                dealAs(w, 'fire', () => spawnZone(w, p.x, p.y, 16, damage * FIRENADO_FLAME, 1, 'firestorm'));
              }
            },
            onHit: (w, p, e) => {
              if (mod === 'maelstrom') for (const o of enemiesWithin(w, p.x, p.y, 60)) pull(w, o, p, MAELSTROM_PULL);
              else stun(w, f, e, 0.6);
              if (mod === 'eyeOfTheStorm' && !held && e.rank !== 'normal') held = e;
            },
          });
        }
        return true;
      },
    },
    // D2's Hurricane: a storm around him while it lasts, freezing and hurting everything in it.
    hurricane: {
      name: 'Hurricane',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'twister', perLevel: 9 }, { from: 'tornado', perLevel: 9 }],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and Blizzard's do (HOR-392, HOR-1227): the top of the wind tree.
      d2Synergies: true,
      cooldown: () => HURRICANE_TIME - 1,
      describe: () =>
        `For ${HURRICANE_TIME}s a storm within ${HURRICANE_RADIUS} yards deals ${HURRICANE_GUST} cold damage ${+(1 / HURRICANE_TICK).toFixed(1)} times a second, chilling.`,
      // strike(): a monster in the storm, struck every HURRICANE_TICK while it lasts.
      damage: (w, l) => ({ min: hurricaneHit(w, l), hits: Math.round(HURRICANE_TIME / HURRICANE_TICK), per: 'a gust', crits: true, rate: 1 / HURRICANE_TICK }),
      cast(world, l, raised = l) {
        const f = field(world);
        if (!aimFire(world, () => nearestEnemies(world, 1, 360)).length) return false;
        const damage = hurricaneHit(world, l);
        f.hurricane = { until: world.time + HURRICANE_TIME, tick: f.hurricane?.tick ?? 0, swirl: 0, damage };
        // Eye Wall (the class balance of 26 Nov): its eye draws the monsters around him in, as a Grim Ward's Lure (lure.ts)
        // at Hurricane's level, gear's +skills in, into the tighter storm and the werewolf's reach.
        if (option(world, 'hurricane') === 'eyeWall') lureAt(world, () => (world.player.life > 0 ? world.player : null), lureReach(raised), HURRICANE_TIME, undefined, 'hurricane');
        return true;
      },
    },
    // D2's Summon Spirit Wolf: a pack of spirit wolves, and ravens still (a maxed Raven's).
    summonSpiritWolf: {
      name: 'Summon Spirit Wolf',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'ravenlore', into: 'summonFenris' },
      cooldown: () => 1.2,
      describe: () => `Up to ${SPIRIT_WOLVES} spirit wolves fight beside you with ${ravenCap(PACK_RAVEN_LEVEL)} ravens, each sweeping bite dealing ${PACK_BLOWS.spiritWolf}.`,
      // An item's at its D2 level (HOR-5261): Crescent Moon's 18.
      gearDescribe: (d2) => `Up to ${SPIRIT_WOLVES} spirit wolves fight beside you, each sweeping bite dealing ${Math.round(petDamage(D2_SPIRIT_WOLF(d2)))}.`,
      // A spirit wolf's bite; a second, its SPIRIT_WOLVES biting each WOLF_ATTACK. The ravens it keeps come on top.
      damage: (w, l) => ({ min: packHit(w, D2_SPIRIT_WOLF(20), chainOf('spirit', l)), per: "a spirit wolf's bite", rate: SPIRIT_WOLVES / WOLF_ATTACK }),
      // From gear (Crescent Moon), its wolves alone, D2's (HOR-5261): none of the ravens nor the chain ours carries.
      cast: (world, l) => raisePack(world, castingFromGear(world) ? [spiritWolves(chainOf('spirit', l))] : [spiritWolves(chainOf('spirit', l, world)), packRavens(world, l)]),
    },
    // D2's Summon Dire Wolf (skills.txt Summon Fenris): fewer, tougher wolves, whose points give the whole pack life; the
    // spirit wolves and ravens stay, as D2 keeps them all.
    summonFenris: {
      name: 'Summon Dire Wolf',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'vitality', into: 'summonGrizzly' },
      cooldown: () => 1.2,
      describe: () =>
        `Up to ${DIRE_WOLVES} dire wolves bite for ${PACK_BLOWS.direWolf}, the pack gets +${Math.round(DIRE_LIFE * 100)}% life, and ${SPIRIT_WOLVES} spirit wolves and ${ravenCap(PACK_RAVEN_LEVEL)} ravens stay.`,
      gearDescribe: (d2) => `Up to ${DIRE_WOLVES} dire wolves fight beside you, each sweeping bite dealing ${Math.round(petDamage(D2_DIRE_WOLF(d2)))}.`,
      // A dire wolf's bite; a second, its DIRE_WOLVES biting each WOLF_ATTACK. The spirit wolves and ravens it keeps
      // come on top.
      damage: (w, l) => ({ min: packHit(w, D2_DIRE_WOLF(20), chainOf('dire', l)), per: "a dire wolf's bite", rate: DIRE_WOLVES / WOLF_ATTACK }),
      cast(world, l, raised = l) {
        // From gear (Wolfhowl), its dire wolves alone, D2's at the item's level (HOR-5261): their life too.
        if (castingFromGear(world)) return raisePack(world, [direWolves({ ...chainOf('dire', l), d2: castingFromCharge(world) ? gearD2Level(world, raised) : undefined })]);
        const chain = chainOf('dire', l, world);
        return raisePack(world, [direWolves(chain), spiritWolves(chain), packRavens(world, l)]);
      },
    },
    // D2's Summon Grizzly: the great bear, whose points give the whole pack damage; the wolves and ravens stay.
    summonGrizzly: {
      name: 'Summon Grizzly',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 1.2,
      describe: () =>
        `A grizzly swipes for ${PACK_BLOWS.grizzly} damage, splashing, and gives the pack +${Math.round(GRIZZLY_MIGHT * 100)}% damage, with ${DIRE_WOLVES} dire wolves, ${SPIRIT_WOLVES} spirit wolves and ${ravenCap(PACK_RAVEN_LEVEL)} ravens.`,
      gearDescribe: (d2) => `A grizzly fights beside you, each splashing swipe dealing ${Math.round(petDamage(D2_GRIZZLY(d2)) * (1 + grizzlyMight(d2)))}.`,
      // The Grizzly's swipe, one each GRIZZLY_ATTACK. The wolves and ravens it keeps come on top.
      damage: (w, l) => ({ min: packHit(w, D2_GRIZZLY(20), chainOf('grizzly', l)), per: "the grizzly's swipe", rate: 1 / GRIZZLY_ATTACK }),
      cast(world, l, raised = l) {
        // From gear (Beast), the Grizzly alone, D2's at the item's level (HOR-5261): none of the wolves and ravens, nor
        // Dire Wolf's life, and its own damage at the item's level.
        if (castingFromGear(world)) return raisePack(world, [grizzly({ ...chainOf('grizzly', l), dire: false, d2: castingFromCharge(world) ? gearD2Level(world, raised) : undefined })]);
        const chain = chainOf('grizzly', l, world);
        // Alpha (HOR-2581): the grizzly and the ravens alone, the wolves' cap none (raisePack keeps to it).
        return raisePack(world, [grizzly(chain), direWolves(chain), spiritWolves(chain), packRavens(world, l)]);
      },
    },
    // D2's Carrion Vine (skills.txt Cycle of Life): a vine that creeps to the fresh corpses near him and eats them,
    // each meal healing him; two poison creepers stay with it.
    cycleOfLife: {
      name: 'Carrion Vine',
      element: 'poison',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'fcr', into: 'vines' },
      cooldown: () => 1.2,
      describe: (l) =>
        `A vine eats corpses near you, each healing ${carrionHeal(l).life} life plus ${carrionHeal(l).share}% of maximum, with ${PACK_CREEPERS} poison creepers.`,
      // The vine deals none: its creepers' poison, as Poison Creeper's at PACK_CREEPER_LEVEL, grown with +skills (HOR-387).
      damage: (w, l) => ({ min: creeperDps(w, PACK_CREEPER_LEVEL) * evolvedScale('cycleOfLife', l), hits: CREEPER_POISON_TIME, per: "a second of a bite's poison", rate: PACK_CREEPERS }),
      // The vine's meals grow with gear's +skills (`gear`), as its hover says; its creepers' poison by softScale (HOR-3915).
      cast(world, l, gear = l) {
        // Its creepers kept to theirs (raisePack): PACK_CREEPERS, or Poison Creeper's option's (HOR-2581).
        const vine = raiseVines(world, ['carrion'], gear);
        return raisePack(world, [creepers(PACK_CREEPER_LEVEL, PACK_CREEPERS, evolvedScale('cycleOfLife', l))]) || vine;
      },
    },
    // D2's Solar Creeper (skills.txt Vines): it eats corpses too, and each meal makes his skills recharge faster for a
    // while (D2's gives mana); the Carrion Vine and two creepers stay with it.
    vines: {
      name: 'Solar Creeper',
      element: 'poison',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 1.2,
      describe: (l) =>
        `Each corpse eaten speeds recharge ${solarHaste(l).meal}% for ${SOLAR_TIME}s, up to ${solarHaste(l).most}%. The Carrion Vine and ${PACK_CREEPERS} creepers stay.`,
      // The vines deal none: their creepers' poison, as Poison Creeper's at PACK_CREEPER_LEVEL, grown with +skills (HOR-387).
      damage: (w, l) => ({ min: creeperDps(w, PACK_CREEPER_LEVEL) * evolvedScale('vines', l), hits: CREEPER_POISON_TIME, per: "a second of a bite's poison", rate: PACK_CREEPERS }),
      cast(world, l, gear = l) {
        const vine = raiseVines(world, ['solar', 'carrion'], gear);
        return raisePack(world, [creepers(PACK_CREEPER_LEVEL, PACK_CREEPERS, evolvedScale('vines', l))]) || vine;
      },
    },
    // D2's Heart of Wolverine: his spirit adds damage, for him and for every summon raised under it.
    heartOfWolverine: {
      name: 'Heart of Wolverine',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'replenish', into: 'spiritOfBarbs' },
      cooldown: () => 1,
      describe: (l) =>
        `It adds +${Math.round(WOLVERINE_DAMAGE * 100)}% damage to your and your summons' blows, +${Math.round(WOLVERINE_RATING * 100)}% Attack Rating and the Oak Sage's +${Math.round(oakLife(SKILL_LEVELS + l - 1) * 100)}% life.`,
      gearDescribe: (d2) =>
        `It adds +${Math.round(gearSpiritBoon('heartOfWolverine', d2).damage * 100)}% damage to your and your summons' blows and +${Math.round(gearSpiritBoon('heartOfWolverine', d2).rating * 100)}% Attack Rating.`,
      // No damage of its own: its boon raises his blows' and his summons'.
      cast: (world, l) => summonSpirit(world, 'heartOfWolverine', l),
    },
    // D2's Spirit of Barbs: monsters that strike him are hurt back (missiles and blocked blows too, barbs()); it keeps
    // the spirits' boons before it.
    spiritOfBarbs: {
      name: 'Spirit of Barbs',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 1,
      describe: () => `Monsters that strike you take ${Math.round(BARBS_THORNS * 100)}% of the damage back, and Wolverine's bonuses stay.`,
      gearDescribe: (d2) => `Monsters whose blows land on you take ${Math.round(gearSpiritBoon('spiritOfBarbs', d2).thorns * 100)}% of the damage back.`,
      // Left out: its thorns are a share of the blow each monster strikes him with (barbs()).
      cast: (world, l) => summonSpirit(world, 'spiritOfBarbs', l),
    },
    // D2's Fury: the werewolf's flurry, blow after blow at the monsters in reach.
    fury: {
      growth: (l) => evolvedScale('fury', l),
      name: 'Fury',
      element: 'physical',
      tree: 2,
      maxLevel: 1,
      evolved: true,
      cooldown: () => FURY_TIME,
      describe: () => `As a werewolf, you strike all in reach ${FURY_BLOWS} times every ${FURY_TIME.toFixed(1)}s for ${weaponBonus(lnShare(100, 17, 20))} weapon damage each.`,
      // strike(): FURY_BLOWS blows a flurry each FURY_TIME, each sweeping a CLEAVE share through those beside its target.
      damage: (w, l) => ({ min: furyHit(w, l), hits: FURY_BLOWS, per: 'a blow', crits: true, rate: FURY_BLOWS * swingsPerSecond(w, FURY_TIME) }),
      cast: (world, l) => wereform(world, l, 'wolf', fury),
    },
    // D2's Maul: the werebear's blows build on each other, and full stacks stun.
    maul: {
      growth: (l) => evolvedScale('maul', l),
      name: 'Maul',
      element: 'physical',
      tree: 2,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'shapeShifting', into: 'shockWave' },
      cooldown: () => BEAR_SWING,
      describe: () =>
        `As a werebear you hit for ${weaponBonus(lnShare(55, 8, 20))} weapon damage, +${Math.round(MAUL_PER_CHARGE * 100)}% a charge up to ${MAUL_MAX}. Full charges stun.`,
      // strike(): a blow each BEAR_SWING, from none to MAUL_MAX charges; the CLEAVE share it splashes comes on top.
      damage: (w, l) => ({ min: maulHit(w, l, 0), max: maulHit(w, l, MAUL_MAX), per: 'a blow', crits: true, rate: swingsPerSecond(w, BEAR_SWING) }),
      gearDescribe: (d2) =>
        `As a werebear you hit for ${weaponBonus(lnShare(55, 8, Math.max(1, d2)))} weapon damage, +${Math.round(MAUL_PER_CHARGE * 100)}% a charge up to ${gearMaul(d2).charges}. Each charged blow stuns, ${gearMaul(d2).stun(1).toFixed(1)}s at one charge.`,
      // An item's (Islestrike's +1) is D2's at its level (gearMaul, HOR-5884).
      cast: (world, l, raised) =>
        wereform(world, l, 'bear', (w, f, level) => (castingFromCharge(w) ? maul(w, f, level, undefined, gearD2Level(w, raised ?? l)) : maul(w, f, level))),
    },
    // D2's Shock Wave: Maul, and every third swing the werebear stomps out a shockwave that stuns everything near.
    shockWave: {
      growth: (l) => evolvedScale('maul', l),
      name: 'Shock Wave',
      element: 'physical',
      tree: 2,
      maxLevel: 1,
      synergies: [{ from: 'maul', perLevel: 5 }],
      evolved: true,
      cooldown: () => BEAR_SWING,
      describe: () => `You Maul as a werebear, every ${SHOCK_EVERY}rd swing stomping the blow out to all within ${SHOCK_RADIUS} yards, stunning.`,
      // strike(): Maul's blow each BEAR_SWING, up to MAUL_MAX charges, and with every SHOCK_EVERY-th the stomp carrying
      // it to the monster and AROUND others within SHOCK_RADIUS (HOR-1093, HOR-1098).
      damage: (w, l) => ({
        min: maulHit(w, l, 0),
        max: maulHit(w, l, MAUL_MAX),
        per: 'a blow',
        crits: true,
        rate: swingsPerSecond(w, BEAR_SWING),
        around: ((1 + AROUND) * ((maulHit(w, l, 0) + maulHit(w, l, MAUL_MAX)) / 2) * swingsPerSecond(w, BEAR_SWING)) / SHOCK_EVERY,
      }),
      cast: (world, l) => wereform(world, l, 'bear', shockWave),
    },
  },

  // His own passives; Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life and Telekinesis are shared.
  passives: {
    // Skills.txt's Shape Shifting: D2's Lycanthropy, his forms' passive.
    shapeShifting: {
      name: 'Lycanthropy',
      tree: 2,
      maxLevel: 5,
      describe: `Your wereforms have +${Math.round(lycanLife(1) * 100)}% more life, +${Math.round((lycanLife(2) - lycanLife(1)) * 100)}% a level.`,
      at: (l) => `Your wereforms have +${Math.round(lycanLife(l) * 100)}% more life.`,
      apply: (p, to, from) => {
        him(p).lycan += to - from;
      },
    },
    // Its life drink is Hunger's now.
    feralRage: {
      name: 'Feral Rage',
      tree: 2,
      maxLevel: 5,
      describe: `It gives +${FERAL_PHYSICAL * 100}% physical damage, and as a werewolf you run ${Math.round(feralSpeed(1) * 100)}% faster, up to ${Math.round(feralSpeed(PASSIVE_LEVELS) * 100)}%.`,
      at: (l) => `It gives +${Math.round(FERAL_PHYSICAL * 100 * l)}% physical damage, and as a werewolf you run ${Math.round(feralSpeed(l) * 100)}% faster, up to ${Math.round(feralSpeed(PASSIVE_LEVELS) * 100)}%.`,
      apply: (p, to, from) => {
        const h = him(p);
        h.feral += to - from;
        if (to === 0) refreshFeral(p, 0);
      },
      // Its physical damage at his own level (HOR-5261); an item's, only as a werewolf, keepBuffs adds.
      refresh: (p, _to, own) => refreshFeral(p, own),
    },
    // D2's Rabies: his bite poisons, and a bitten monster spreads it to the monsters around it while it lasts.
    rabies: {
      name: 'Rabies',
      tree: 2,
      element: 'poison',
      maxLevel: 5,
      describe: `Your wereform blows add ${RABIES_POISON * RABIES_TIME} poison over ${RABIES_TIME}s, and a bitten monster spreads it to those around it.`,
      at: (l) => `Your wereform blows add ${RABIES_POISON * RABIES_TIME * l} poison over ${RABIES_TIME}s, and a bitten monster spreads it to those around it.`,
      apply: (p, to, from) => {
        him(p).rabies += to - from;
      },
    },
    // D2's Hunger: his blows drink life, in either form.
    hunger: {
      name: 'Hunger',
      tree: 2,
      maxLevel: 5,
      describe: `Your wereform blows heal you ${Math.round(HUNGER_LEECH(1) * 100)}% of their damage.`,
      at: (l) => `Your wereform blows heal you ${Math.round(HUNGER_LEECH(l) * 100)}% of their damage.`,
      apply: (p, to, from) => {
        him(p).hunger += to - from;
      },
    },
    fireClaws: {
      name: 'Fire Claws',
      tree: 2,
      element: 'fire',
      maxLevel: 5,
      describe: `+${FIRE_CLAWS * 100}% fire damage, and claw and paw blows add ${Math.round(D2_FIRE_CLAWS(passiveLevel(1)))} fire, more with fire skills.`,
      at: (l) => `+${Math.round(FIRE_CLAWS * 100 * l)}% fire damage, and claw and paw blows add ${Math.round(D2_FIRE_CLAWS(passiveLevel(l)))} fire, more with fire skills.`,
      apply: (p, to, from) => {
        p.mastery.fire += FIRE_CLAWS * (to - from);
        him(p).fireClaws += to - from;
      },
    },
    cycloneArmor: {
      name: 'Cyclone Armor',
      tree: 3,
      maxLevel: 5,
      describe: `+${CYCLONE_COLD * 100}% cold damage. Winds take ${CYCLONE_SHARE * 100}% of fire, cold and lightning hits, up to ${cycloneLife(1)}, regrowing in ${CYCLONE_REGROW}s`,
      at: (l) => `+${Math.round(CYCLONE_COLD * 100 * l)}% cold damage. Winds take ${CYCLONE_SHARE * 100}% of fire, cold and lightning hits, up to ${cycloneLife(l)}, regrowing in ${CYCLONE_REGROW}s`,
      apply: (p, to) => {
        setAbsorb(p, 'cycloneArmor', to > 0 ? cycloneHit : undefined);
        if (to === 0) refreshCyclone(p, 0);
      },
      // Its cold damage and the absorb's level his own (HOR-5261): an item's is D2's absorb at the item's level alone.
      refresh: (p, _to, own) => refreshCyclone(p, own),
    },
    // D2's druid has no summoning passive: these two are his D2 class pelts (HOR-153), as the shared passives are D2
    // items. Ravenlore's mod is +7 to Raven, the beasts' line; Spirit Keeper's name is the spirits'. Their icons
    // aren't his own (ui.ts), so they take free slots on his Summoning tree; as items, no +skills reach them (HOR-2253).
    ravenlore: {
      name: 'Ravenlore',
      tree: 1,
      item: true,
      maxLevel: 5,
      describe: `Your ravens, wolves, grizzly and creepers get +${BEAST_MASTERY * 100}% life and damage.`,
      at: (l) => `Your ravens, wolves, grizzly and creepers get +${Math.round(BEAST_MASTERY * 100 * l)}% life and damage.`,
      apply: (p, to, from) => {
        him(p).beast += to - from;
      },
    },
    spiritKeeper: {
      name: 'Spirit Keeper',
      tree: 1,
      item: true,
      maxLevel: 5,
      describe: `Your spirits' bonuses, vines' gifts and creepers' poison are ${SPIRIT_MASTERY * 100}% stronger.`,
      at: (l) => `Your spirits' bonuses, vines' gifts and creepers' poison are ${Math.round(SPIRIT_MASTERY * 100 * l)}% stronger.`,
      apply: (p, to, from) => {
        him(p).spirit += to - from;
      },
    },
  },
});

/** Feral Rage's physical damage at his own level `own` (HOR-5261): an item's comes as a werewolf alone (keepBuffs). */
function refreshFeral(p: Player, own: number) {
  const h = him(p);
  p.mastery.physical += FERAL_PHYSICAL * (own - h.feralOwn);
  h.feralOwn = own;
}

/** Cyclone Armor's cold damage and absorb at his own level `own` (HOR-5261): an item's absorbs at its own D2 level. */
function refreshCyclone(p: Player, own: number) {
  const h = him(p);
  p.mastery.cold += CYCLONE_COLD * (own - h.cycloneOwn);
  h.cycloneOwn = own;
}

/** Keeps at most `cap` of a group, the newest going first. */
function trim(world: World, group: string, cap: number) {
  const list = minionsOf(world, group);
  for (const m of list.slice(cap)) killMinion(m);
}
