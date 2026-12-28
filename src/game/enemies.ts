import { craftAura, craftLife, craftMight } from './craftRun.ts';
import { playedObject } from './itemStandIns.ts';
import { SimMath } from './simMath.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { simRandom } from './simRandom.ts';
import { Sprite } from 'pixi.js';
import { chillPace, isChilled } from './chill.ts';
import { afflict, burnMana, cursePlayer, freezePlayer, hitElement } from './playerAfflictions.ts';
import { monsterLabel, PROBE, probeBlink, slowedBy, takenFrom } from './balanceProbe.ts';
import { struckBy } from './deathCause.ts';
import { play, type PlayOptions } from './audio.ts';
import { DAMAGE_PER_D2, LIFE_PER_HP, missileEffect, monsterType, primeAnims, type Attack, type Behaviour, type HitEffect } from './bestiary.ts';
import { ELITE_LEVELS, FRESH_HARD_LEAD } from './experience.ts';
import { itemLevelAt } from './items.ts';
import { auraBlow, auraHaste, auraMight, bearAura, releaseAuras, rollAura, type MonsterAuraId } from './monsterAuras.ts';
import { modResists } from './randomUniques.ts';
import { asBlow, blockHit, BURST_MODS, damageEnemy, enchantedBursts, hurtPlayer, takeHit } from './combat.ts';
import { monsterHits } from './defense.ts';
import { BASE_SPEED, MAX_ENEMIES, MAX_RADIUS } from './config.ts';
import { GATHER, LEFT_BEHIND, leftBehind } from './field.ts';
import { fieldRadius, spawnReach } from './reach.ts';
import { farmScale } from './acts/cows.ts';
import type { UberLevel } from './acts/pandemonium.ts';
import { experienceLevel, metLevel, NORMAL_LEAD, TERROR_ZONE } from './experience.ts';
import {
  actBossHitShare,
  CONTINUED_BOSS,
  continuedRun,
  CONTINUED_TAKEN,
  DIFFICULTY,
  FRESH_HARD_BOSS,
  hitShare,
  monsterClock,
  playersAt,
  playersDamage,
  playersExperience,
  playersLife,
  TAKEN,
  takenShares,
  tierBossPlayers,
  type Difficulty,
} from './difficulty.ts';
import { tierBossLevel, tierScale } from './terror.ts';
import { tierBalance, tierBossBalance, type TierBalance } from './terrorBalance.ts';
import { tierAura } from './terrorAffixes.ts';
import { fresh, schedule, spawnCorpse, spawnMissile } from './effects.ts';
import { missileDirection, missileFrame } from './missiles.ts';
import { levelRatio } from './monlvl.ts';
import { tierLifeCurve } from '../leaderboard/rules.ts';
import { fireMissile, hitMods, missileDamage } from './monsterMissiles.ts';
import { animFrame, d2Direction, floorSpeed, type Anim, type AnimSet } from './sprites.ts';
import { thornsBack } from './strikes.ts';
import { prisonSpots } from './bonePrison.ts';
import { viewCentre } from './cull.ts';
import { nearestBody } from './summonBodies.ts';
import type { Corpse, Element, Enemy, EnemyKind, EnemyMode, EnemyRank, Remains, World } from './types.ts';
import { timedAlong, timedAnim } from './timings.ts';
import { artIn, kept } from './monsterBank.ts';

/**
 * Monsters on the field. Each plays D2's modes the way D2 does: WL to walk, A1/A2 to hit (the hit lands on the
 * animation's attack frame from animdata.d2, so stepping away in time makes it miss), GH when a single hit takes an
 * eighth of its life, its death (DT) left as a corpse, and the death backwards when a Fallen Shaman raises it.
 * How it moves and when it attacks is its type's behaviour (bestiary.ts).
 */

// How elites scale their base monster. Hand-tuned fallbacks grow, as they always did; D2's own monsters keep their
// size (D2 never scales elites), and act bosses' monstats life is already boss-sized.
const ELITE = {
  fallback: {
    champion: { life: 10, speed: 1.15, damage: 1.5, size: 1.35, xp: 10, tint: 0x6f8fff },
    boss: { life: 40, speed: 1, damage: 2, size: 1.6, xp: 30, tint: 0xd4b04a },
    actBoss: { life: 120, speed: 1, damage: 2.5, size: 1, xp: 60, tint: 0xffffff },
  },
  // Experience as D2's (HOR-455, D2MOO MonsterUnique.cpp): MONSTERUNIQUE_UMod4_LevelBonus sets a unique's (and its
  // minions', UNIQUE_MINION_XP) to five times its monster's, and MONSTERUNIQUE_UMod16_Champion takes two fifths off a
  // champion's, three times.
  d2: {
    champion: { life: 8, speed: 1.15, damage: 1.5, size: 1, xp: 3, tint: 0xffffff },
    boss: { life: 12, speed: 1, damage: 1.25, size: 1, xp: 5, tint: 0xffffff },
    // Life: ACT_BOSS_LIFE.
    actBoss: { life: 1, speed: 1, damage: 1, size: 1, xp: 4, tint: 0xffffff },
  },
};
/** Super uniques of D2 bosses (Blood Raven, The Smith, Griswold) get this instead of the boss life multiplier: their monstats life is boss-sized already. */
const QUEST_BOSS_LIFE = 3;
/** The Smith's life is boss-sized (101 points, beside Griswold's 103), but monstats gives him no boss flag (HOR-3968). */
const BOSS_SIZED = new Set(['smith']);
/**
 * A catalog act boss's life over its monstats life (HOR-456): D2's own, at the level it meets the hero (meetHerLevel),
 * times the run's toughening (actBossScale, by monsterClock), which stands in for a survivor build's power over a D2
 * character's, and this. It replaces 2048 · √(life / 4096) × each act's factor (3, 2, 1.5, 1.25 and 2): with D2's levels
 * carrying the climb from boss to boss, one factor puts each act's fight at 30-90 s
 * (docs/balance/2026-10-17-boss-levels.md).
 */
export const ACT_BOSS_LIFE = 0.4;

/**
 * Whether a skill that takes over a monster's AI can take it: Terror, Howl, Dim Vision, Confuse (HOR-9561). D2 never lets
 * one take a monster whose monstats row has `boss` set (D2Common CanSwitchAI, through MONSTERAI_CanApplyDebuffState and
 * MONSTERAI_ApplyTerrorToMonster): the act bosses, and Uber Tristram's Prime Evils and the Diablo Clone, which come here
 * in a super unique's rank. A super unique's own row has it unset, so it's taken, for less time (their skills' ranks).
 */
export const swayed = (e: Enemy) => e.rank !== 'actBoss' && !e.prime && !e.clone;
/** D2 gives a unique's (or champion's) minions +100% life. */
const MINION_LIFE = 2;
/** A unique's minion gives five times its monster's experience, as its unique does (UMod4_LevelBonus, HOR-455). */
const UNIQUE_MINION_XP = 5;

const ATTACK_COOLDOWN = 0.8;
/** Rest after a D2 attack animation before the next (D2's aidel is 15 frames). */
const ATTACK_REST = 0.6;
const WALK_FPS = 14;
const D2_FPS = 25;
/** Melee reaches this far past touching, and a swing still lands if you're this much further when it connects. */
const REACH = 6;
const REACH_SLACK = 14;
/** Distance a ranged monster likes to keep, and seconds between shots. */
const RANGED_DISTANCE = 220;
const SHAMAN_DISTANCE = 190;
const SHOT_REST: [number, number] = [1.8, 3.2];
/** Fallen Shamans raise dead Fallen this close, this long after they fell, this often. */
const RAISE_RANGE = 280;
const RAISE_WINDOW = 12;
const RAISE_REST = 3.5;
const MAX_REMAINS = 80;
/** Blood Raven raises zombies this often, a few at a time, up to this many standing. */
const RAVEN_RAISE_EVERY = 9;
const RAVEN_ZOMBIES = 8;
/** Nests lay a crow this often, up to this many around them. */
const NEST_REST = 5;
const NEST_BROOD = 5;
/** Andariel alternates her poison spray and poison nova this often, when you're this close. */
const ANDARIEL_SKILL_REST: [number, number] = [4.5, 6.5];
const ANDARIEL_SKILL_RANGE = 340;
const NOVA_BOLTS = 24;
/** Greater Mummies (Radament) raise the undead that fell this close, this often, keeping this far off. */
const MUMMY_RAISE_RANGE = 260;
const MUMMY_RAISE_REST = 4.5;
const MUMMY_DISTANCE = 170;
/** Sand Leapers leap at you from between these distances, this often; the leap carries them over its A1's first frames. */
const LEAP_RANGE: [number, number] = [60, 250];
const LEAP_REST: [number, number] = [2.5, 4.5];
const LEAP_FRAMES = 8;
/**
 * Claw Vipers' SerpentCharge, Duriel's Charge, a Siege Beast's and the Reanimated Horde's charges: from this far, this
 * often, this much faster than they walk, for at most this long.
 */
const CHARGE = {
  charger: { range: [80, 300] as [number, number], rest: [3, 5] as [number, number], pace: 2.2, time: 0.9 },
  duriel: { range: [100, 460] as [number, number], rest: [4.5, 7.5] as [number, number], pace: 1.9, time: 1.2 },
  siege: { range: [100, 340] as [number, number], rest: [4.5, 7.5] as [number, number], pace: 2, time: 1.1 },
  horde: { range: [70, 260] as [number, number], rest: [3.5, 6] as [number, number], pace: 2, time: 0.8 },
};
/** Duriel's Holy Freeze: you're chilled (slowed by half) while you stay this close to him. */
const HOLY_FREEZE_RADIUS = 210;
const HOLY_FREEZE_CHILL = 0.35;
/** Sand Maggots lay an egg this often, up to this many at a time; eggs hatch this long after they're laid, into this many young. */
const LAY_REST: [number, number] = [6, 10];
const MAGGOT_BROOD = 4;
/** No laying past this many monsters on the field: the young would crowd out the act's own. */
const BROOD_FIELD_LIMIT = MAX_ENEMIES - 100;
const HATCH_AFTER: [number, number] = [3, 6];
const HATCH_RANGE = 420;
const YOUNG: [number, number] = [1, 2];
/** Missiles fired as a ring around the caster rather than as a shot (the Summoner's and Mephisto's Frost Nova), and how many. */
const NOVA_MISSILES: Record<string, number> = { frostnova: 20, mephfrostnova: 20 };
/**
 * Zakarum priests and the Council heal a hurt ally this close, this often, by this share of its life (ZakarumHeal).
 * D2 1.14d's heals a roll between 15 + 5 × level and 50% of its life (skills.txt calc1, calc2), its level the
 * monster's plus difficultylevels.txt's MonsterSkillBonus (7 on Hell): 50% every heal on Hell. Ours stays under it, as
 * a share of life too, so it weighs the same against Terror's life (HOR-3966).
 */
const HEAL_RANGE = 300;
const HEAL_REST: [number, number] = [5, 8];
const HEAL_SHARE = 0.35;
/**
 * The life under which each heals one (HOR-4056, D2MOO AiThink.cpp): a Zakarum priest a Zealot or a Cantor at 60% or
 * less (AITHINK_TargetCallback_ZakarumPriest), a Council Member any of them under 75% (AITHINK_TargetCallback_HighPriest),
 * ours under 70%.
 */
export const HEAL_UNDER = { priest: 0.6, council: 0.7 };
/**
 * The High Council's fight (HOR-3966, D2 1.14d's HighPriest AI): which of its monstats aip parameters is its chance, in
 * percent, each time it thinks, to engage you once you're in its reach (60-75%), to shoot its lightning from afar
 * (75-80%), to disengage (8-11%), and to loose its lightning while engaged and close (12-15%). The fallback is
 * councilmember3's on Hell, for an extraction without aip.
 */
export const COUNCIL_AIP = { engage: 1, shoot: 5, disengage: 6, lightning: 7 };
/**
 * Out of your reach and disengaged, a think that neither heals nor shoots walks up on this share of them, and on the
 * rest engages you from where it stands (D2's own 80%, no aip): engaged, it comes on and heals nothing till it disengages.
 */
export const COUNCIL_WALK_UP = 0.8;
const COUNCIL_FALLBACK_AIP = [65, 15, 75, 50, 80, 9, 12, 30];
/** How near you an engaged Council Member looses its lightning on its roll: D2's 6 subtiles. */
const COUNCIL_CLOSE = 6 * 16 * Math.SQRT2;
/**
 * Spiders spin a web at you from this far, this often; it slows you by a chill's half for this long, as its own state
 * (Afflictions.webbed, HOR-1067): D2's "slowed", which isn't cold, so it draws no blue and Cannot Be Frozen doesn't stop it.
 */
const WEB_RANGE: [number, number] = [70, 260];
const WEB_REST: [number, number] = [5, 9];
const WEB_SLOW = 2.5;
/** Mephisto casts within this distance, this often, picking a skill by these weights. */
const MEPHISTO_RANGE = 440;
const MEPHISTO_REST: [number, number] = [1.6, 2.8];
type MephistoSkill = 'lightning' | 'bolt' | 'skull' | 'frost' | 'blizzard' | 'poison';
const MEPHISTO_SKILLS: [MephistoSkill, number][] = [
  ['lightning', 3],
  ['bolt', 2.5],
  ['skull', 2.5],
  ['frost', 1.5],
  ['blizzard', 1.2],
  ['poison', 0.8],
];
/** The missile each of his skills fires (skills.txt srvmissile), which has to be in for him to cast it. */
const MEPHISTO_MISSILE: Record<MephistoSkill, string> = {
  lightning: 'monsterlight',
  bolt: 'chargedbolt',
  skull: 'mephisto',
  frost: 'mephfrostnova',
  blizzard: 'blizzardcenter',
  poison: 'primepoisoncloud',
};
/** PrimeBolt at his level 6 throws lvl + 2 charged bolts, fanned over this arc. */
const MEPHISTO_BOLTS = 8;
const BOLT_ARC = 1.1;
/** His Blizzard: this many shards falling over this long, this far around where you stood, each hitting this wide. */
const BLIZZARD_SHARDS = 18;
const BLIZZARD_TIME = 2;
const BLIZZARD_SPREAD = 130;
const BLIZZARD_RADIUS = 26;
/** His Poison Nova's clouds roll out this much faster than their missiles.txt crawl. */
const POISON_NOVA_CLOUDS = 18;
const POISON_NOVA_PACE = 2.2;
/**
 * What his skills deal where missiles.txt leaves it to the skill (survivor-scaled, like bestiary.ts): MephFrostNova's
 * 40–60 cold and its chill, a charged bolt's lightning, a blizzard shard's cold.
 */
const MEPH_FROST: HitEffect = { type: 'cold', damage: 50, duration: 3 };
const MEPH_BOLT: HitEffect = { type: 'ltng', damage: 18, duration: 0 };
const MEPH_SHARD: HitEffect = { type: 'cold', damage: 20, duration: 2 };
/** Izual casts his Frost Nova (SC) when you're this close, this often; its ring chills and deals this much cold (survivor-scaled). */
const IZUAL_NOVA_RANGE = 200;
const IZUAL_NOVA_REST: [number, number] = [3, 5];
const IZUAL_NOVA: HitEffect = { type: 'cold', damage: 36, duration: 2.5 };
/**
 * Oblivion Knights curse you with Decrepify from this far, while you aren't cursed already: D2's OblivionKnight AI waits
 * out its curse timer after each curse (monstats aip3: 500, 350 and 200 frames on Normal, Nightmare and Hell), then
 * curses on half its thinks (aip4), a think every ATTACK_REST (aidel).
 */
const CURSE_RANGE = 320;
const CURSE_TIMER: Record<Difficulty, number> = { normal: 500 / D2_FPS, nightmare: 350 / D2_FPS, hell: 200 / D2_FPS };
const CURSE_CHANCE = 0.5;
/**
 * Of an Oblivion Knight's shots, this share are Bone Spirits, the rest his poison skulls: half D2's 30% (aip6), on every
 * difficulty (HOR-933). A survivors field holds a crowd of knights at once, where D2 brings a few, and the homing
 * spirits dealt 54% of Act IV's damage on the pack: 11 of 21 fresh Normal runs died in Act IV, mostly before Diablo, and
 * the user found them "very annoying and deadly" (19 Oct). At 15% in Normal, 5 of 21 died.
 */
const BONE_SPIRIT_SHARE = 0.15;
/**
 * Megademons breathe their Inferno from this close, this often: this many flames, one every BREATH_EVERY, each this
 * share of a swing as fire. D2's Megademon AI breathes within its skill level in subtiles (8 for a Venom Lord: about
 * 180 px across) on aip1% of its thinks once its timer (aip6: 75 frames) is out. MegademonInferno (skills.txt) looses a
 * megademoninferno every calc3 2 frames for Param1's 15: 8 flames over 14 frames (D2MOO SkillMonst.cpp SrvDo095).
 */
const BREATH_RANGE = 170;
const BREATH_REST: [number, number] = [3, 5];
const BREATH_FLAMES = 8;
const BREATH_EVERY = 2 / D2_FPS;
const BREATH_SHARE = 0.25;
const BREATH_SPREAD = 0.35;
/**
 * Corpse Spitters (D2Game's Regurgitator AI) spit only what they've eaten. Each think one goes for the nearest fresh
 * soft corpse within aip6 subtiles (smell distance: 25 on Normal) on aip5% of them (6%), or out of reach of the player
 * on aip4% (10%) of the aip3% (50%) it doesn't walk up; at it, it eats it (RegurgitatorEat, S1), steps out of your
 * reach, spits it at you (A2, regurgitatorcorpse) and escapes. Unfed, it walks up and hits (A1, on aip1%: 80%).
 * It used to shoot a corpse like an archer every two or three seconds, from nothing: 48-50 a hit (missiles.txt's 25-55,
 * survivor-scaled), 5 deaths in the 2026-10-14 report (HOR-202). It walks to a corpse for at most SPIT_HUNT seconds (D2
 * gives up after 6 steps), and backs off for SPIT_ESCAPE seconds after spitting.
 */
const SPIT_EAT_REACH = 24;
const SPIT_HUNT = 3;
const SPIT_ESCAPE = 1.2;
/** Vile Mothers give birth this often, a few young at a time, while their brood numbers fewer than this. */
const BIRTH_REST: [number, number] = [6, 10];
const BIRTH_YOUNG = 2;
const VILE_BROOD = 4;
/** Diablo casts within this distance, this often, picking a skill by these weights (Cold Touch only up close). */
const DIABLO_RANGE = 460;
const DIABLO_REST: [number, number] = [1.4, 2.6];
type DiabloSkill = 'diabLight' | 'diabFire' | 'diabWall' | 'diabCold' | 'diabPrison' | 'diabGeddon';
const DIABLO_SKILLS: [DiabloSkill, number][] = [
  ['diabLight', 3],
  ['diabFire', 2],
  ['diabWall', 2],
  ['diabCold', 2.5],
  ['diabPrison', 1],
];
/** The Diablo Clone's (HOR-406): Diablo's, and his Armageddon (monstats.txt diabloclone Skill8 Diablogeddon, level 5). */
const CLONE_SKILLS: [DiabloSkill, number][] = [...DIABLO_SKILLS, ['diabGeddon', 1.5]];
/** Each skill's monstats mode, the missile it needs in (if any), and its skills.txt name (its cast sound). */
const DIABLO_SKILL: Record<DiabloSkill, { mode: string; missile: string | null; skill: string }> = {
  diabLight: { mode: 'SC', missile: 'diablight', skill: 'diablight' },
  diabFire: { mode: 'S1', missile: 'diabfire', skill: 'diabfire' },
  diabWall: { mode: 'S3', missile: 'diabwall', skill: 'diabwall' },
  diabCold: { mode: 'S2', missile: null, skill: 'diabcold' },
  diabPrison: { mode: 'S3', missile: null, skill: 'diabprison' },
  diabGeddon: { mode: 'S3', missile: 'diablogeddontail', skill: 'diablogeddon' },
};
/**
 * The Clone's Armageddon (HOR-406, skills.txt Diablogeddon): while it lasts, burning rocks fall round him, this often,
 * within this far, a share of them on you when you're that near, each this long in its fall, blasting this wide for
 * Diablo's Fire Nova flame times D2's ratio (Diablogeddon's fire at level 5, 85-139, over diabfire's at his level 4, 44).
 * As the Druid's Armageddon falls (druid.ts armageddonOn), on D2's own diablogeddon tail, rock and blast.
 */
const GEDDON_TIME = 10;
const GEDDON_ROCK = 0.2;
const GEDDON_REACH = 300;
const GEDDON_ON_HER = 0.34;
const GEDDON_FALL = 0.45;
const GEDDON_BLAST = 45;
const GEDDON_MISSILES = ['diablogeddontail', 'diablogeddonrock', 'diablogeddonexplosion'];
/** His Red Lightning Hose: this many bolts over this long, swept after you as you move, each this much lightning. */
const HOSE_BOLTS = 16;
const HOSE_TIME = 1.2;
const HOSE_SPREAD = 0.14;
const HOSE: HitEffect = { type: 'ltng', damage: 14, duration: 0 };
/** His Fire Nova: a ring of this many flames, rolling out this much slower than diabfire's own speed. */
const FIRE_NOVA_FLAMES = 28;
const FIRE_NOVA_PACE = 0.45;
const FIRE_NOVA: HitEffect = { type: 'fire', damage: 40, duration: 0 };
const GEDDON: HitEffect = { type: 'fire', damage: Math.round((FIRE_NOVA.damage * 112) / 44), duration: 0 };
/**
 * His Firestorm (DiabWall: diabwallmaker leaving diabwall flames): this many trails snaking at you, fanned this wide, a
 * flame every this far out to this far, laid this fast.
 */
const FIRESTORM_TRAILS = 3;
const FIRESTORM_FAN = 0.32;
const FIRESTORM_STEP = 26;
const FIRESTORM_REACH = 400;
const FIRESTORM_PACE = 0.035;
const FIRESTORM_SWAY = 16;
const FIRESTORM_RADIUS = 16;
const FIRESTORM: HitEffect = { type: 'fire', damage: 22, duration: 0 };
/**
 * His Cold Touch reaches this far past a swing; it deals this much (DiabCold's magic damage) and freezes this long, which
 * on the hero is a chill of that length, as D2 1.14d's freeze on a player (playerAfflictions.ts freezePlayer, HOR-8238).
 */
const COLD_TOUCH_REACH = 50;
const COLD_TOUCH_DAMAGE = 60;
const COLD_TOUCH_FREEZE = 1.5;
/**
 * His Bone Prison: four pieces (boneprison1–4) rise round you (bonePrison.ts); you're held inside, this far of its
 * middle, until they're broken or crumble this long after. He casts it from this far, no more often than this.
 */
const PRISON_ROOM = 28;
const PRISON_TIME = 5;
const PRISON_RANGE = 380;
const PRISON_REST = 14;
/** Teleporting uniques (Icehawk Riftwing, Wyand Voidbringer) blink this close to you, this often, from at least this far. */
const BLINK_TO = 90;
const BLINK_REST: [number, number] = [3.5, 6];
const BLINK_FROM = 160;
/** Demon Imps blink (Imp Teleport, S1) about this often, to between these distances from you. */
const IMP_BLINK_REST: [number, number] = [3.5, 7];
const IMP_BLINK_TO: [number, number] = [150, 260];
/** A Siege Beast's rider sits this high on its back, and shoots from there while it can see you. */
const RIDER_LIFT = 44;
const RIDER_RANGE = 420;
/** Death Maulers dig in from this far, this often; the spikes burst under where you stood this long after, this wide. */
const MAUL_RANGE: [number, number] = [90, 330];
const MAUL_REST: [number, number] = [4, 7];
const MAUL_TRAVEL = 0.35;
const MAUL_RADIUS = 30;
/** Frozen Horrors (and Nihlathak) breathe their Arctic Blast from this close, this often: a cone of this many shards. */
const ARCTIC_RANGE = 210;
const ARCTIC_REST: [number, number] = [4, 7];
const ARCTIC_SHARDS = 7;
const ARCTIC_CONE = 0.55;
/** The Reanimated Horde rises again this long after it falls, once. */
const HORDE_RISE: [number, number] = [2.5, 4.5];
/** Vile Witches and Stygian Furies curse you with Amplify Damage this often, from this close. */
const WITCH_CURSE_REST: [number, number] = [7, 12];
const WITCH_CURSE_RANGE = 420;
/**
 * Nihlathak's Corpse Explosion: on bodies this close to you, from this far, this often, a few at a time; each blast hurts
 * this wide, half of it fire (D2's 10–20% of the body's life, here a flat hit near a Normal corpse's).
 */
const CORPSE_REACH = 520;
const CORPSE_NEAR = 150;
const CORPSE_REST: [number, number] = [2.2, 3.6];
const CORPSE_RADIUS = 70;
const CORPSE_DAMAGE = 45;
const CORPSES_PER_CAST = 2;
/** He breathes his Arctic Blast from as far as he keeps from you. */
const NIHLATHAK_ARCTIC_RANGE = 300;
/** He teleports away when you come this close (at most this often), to about this far. */
const NIHLATHAK_CROWDED = 140;
const NIHLATHAK_BLINK_REST = 3;
const NIHLATHAK_AWAY: [number, number] = [240, 320];
/** Talic's Whirlwind: from this far, this often, spinning this long and hitting this often. */
const WHIRL_RANGE: [number, number] = [50, 300];
const WHIRL_REST: [number, number] = [4, 6.5];
const WHIRL_TIME = 1.6;
const WHIRL_HIT_EVERY = 0.3;
/** Madawc's Shout: this often, hardening the Ancients near him (taking this share of damage) for this long. */
const SHOUT_REST: [number, number] = [9, 13];
const SHOUT_RANGE = 400;
const SHOUT_TIME = 8;
const SHOUT_RESIST = 0.75;
/** Baal's Festering Appendages: this many, this far around you, up for this long; they lash from a little further than they stand. */
const TENTACLES: [number, number] = [3, 5];
const TENTACLE_RING: [number, number] = [60, 150];
const TENTACLE_TIME: [number, number] = [9, 13];
const TENTACLE_REACH = 28;
/** Baal casts within this distance, this often, picking a skill by these weights. */
const BAAL_RANGE = 460;
const BAAL_REST: [number, number] = [1.5, 2.6];
type BaalSkill = 'hoarfrost' | 'incineration' | 'manaRift' | 'tentacles' | 'effigy';
const BAAL_SKILLS: [BaalSkill, number][] = [
  ['hoarfrost', 3],
  ['incineration', 2],
  ['manaRift', 2.5],
  ['tentacles', 1.2],
  ['effigy', 0.8],
];
/** The mode each plays (monstats Sk*mode; Vile Effigy, cast from code, on S3) and the missile it needs in. */
const BAAL_MODE: Record<BaalSkill, string> = { hoarfrost: 'A1', incineration: 'S3', manaRift: 'S1', tentacles: 'S2', effigy: 'S3' };
const BAAL_MISSILE: Record<BaalSkill, string | null> = {
  hoarfrost: 'baal cold maker',
  incineration: 'baal nova',
  manaRift: 'baal inferno',
  tentacles: null,
  effigy: null,
};
/** Hoarfrost: a ring of this many cold makers, each leaving its trail; Incineration: a ring of this many fire bolts. */
const HOARFROST_SHARDS = 16;
const HOARFROST_TRAIL = 0.1;
const INCINERATION_BOLTS = 24;
/**
 * Mana Rift (Baal Inferno): a stream of this many bolts this far apart, fanned this wide, flying this long. D2's frames
 * (skills.txt Baal Inferno: Param1 20 frames of fire, density 2, a bolt every 2 frames): its bolts are NextHit with
 * NextDelay 4 (monsterMissiles.ts NEXT_HIT, HOR-1507), so one standing in the stream takes every other bolt, 5 of 10.
 */
export const RIFT_BOLTS = 10;
export const RIFT_EVERY = 2 / D2_FPS;
const RIFT_SPREAD = 0.3;
const RIFT_LIFE = 1.4;
/**
 * What his skills deal, survivor-scaled like bestiary.ts: Baal Cold Missiles' 20–40 cold and its chill, Baal Nova's
 * 50–75 fire, a Mana Rift bolt's magic (D2's Baal Inferno drains mana too; the hero here has none).
 */
const BAAL_COLD: HitEffect = { type: 'cold', damage: 60, duration: 4 };
const BAAL_FIRE: HitEffect = { type: 'fire', damage: 70, duration: 0 };
// The 8 bolts that all struck her before HOR-1507 dealt 45 each: the 5 that strike her of D2's 10 deal what they did.
const BAAL_RIFT = (45 * 8) / 5;
/** Vile Effigy: once he's this hurt, a clone with this share of his life (monstats: 1901 of 6336), one at a time. */
const EFFIGY_BELOW = 0.85;
const EFFIGY_LIFE = 0.3;
/** His teleport: when you're this far, this often, to this close. */
const BAAL_BLINK_FROM = 280;
const BAAL_BLINK_REST: [number, number] = [5, 9];
const BAAL_BLINK_TO = 150;
/**
 * Boss speed as a share of the player's: near, of her pace before Faster Run/Walk (BASE_SPEED), so her run/walk gear,
 * passive and haste outpace it as D2's do (HOR-693); catching up from off-screen, of her pace as it is, so a boss is
 * never lost behind a quick hero.
 */
const BOSS_PACE = 0.9;
const BOSS_CATCH_UP = 1.2;
/**
 * A monster this near her has her in sight and charges: one whose D2 AI runs at its target (AITACTICS_RunToTarget*,
 * RunCloseToTargetUnit) runs at its monstats Run, and walks at its Velocity farther off (bestiary.ts approachVelocity,
 * HOR-458). About the view's radius, the centre to a corner: what walks into view comes on at a run.
 */
export const CHASE_RANGE = 500;
// With real sprites, champions keep their colours and only get a light D2-style tint (D2 names them in blue).
const SPRITE_TINT = { champion: 0xb4c4ff, boss: 0xffe2a0 };
const HIT_FLASH_TINT = 0xff7070;
const CHILL_TINT = 0x8fc8ff;
const GHOSTLY_ALPHA = 0.55;
/** Monsters of an unloading look back off this much faster, and go this far past the edge of the view. */
const RETIRE_PACE = 1.3;
const RETIRE_MARGIN = 60;

/** D2's monster mods, as far as they're cheap: what they do to the monster itself (their hits are hitMods()). */
const MODS: Record<string, { might?: number; speed?: number; haste?: number; resist?: number; life?: number }> = {
  // Super unique mods (monumod.txt).
  strong: { might: 2 },
  fast: { speed: 1.4, haste: 1.5 },
  // Champion flavours. MONSTERUNIQUE_UMod37_Fanatic: −70% Defense and a velocity bonus by its monstats Velocity; no attack
  // rate (D2 times a monster's attacks by attackrate, never velocitypercent), so it swings at a champion's pace. Its 1.6
  // haste had no reason (HOR-2864). Its movement stays ×1.2, under D2's bonus on slow kinds, as raising it would toughen it.
  fanatic: { speed: 1.2 },
  // MONSTERUNIQUE_UMod39_Berserk (HOR-1007): a quarter of a champion's life, +300% × ChampionDamageBonus (90/75/66)
  // damage instead of a champion's +100% × it, 1.95/1.86/1.80 a champion's blow, and no champion's +20% pace (it never
  // calls UMod16_Champion). UMod36_Ghostly: 80% physical resistance (randomUniques.ts modResists) and its monster's pace
  // (UMod16 returns before the velocity bonus for it).
  berserker: { might: 1.85, life: 0.25, speed: 1 / ELITE.d2.champion.speed },
  ghostly: { speed: 1 / ELITE.d2.champion.speed },
  // Possessed champions (HOR-455), on every difficulty as monumod.txt's cpick rolls them: MONSTERUNIQUE_UMod38_Possessed
  // doubles a champion's life (×6/×5/×4 its monster's on Normal/Nightmare/Hell), and no curse takes it (afflictions.ts).
  possessed: { life: 2 },
  // Magic Resistant, Stone Skin and the Enchanteds raise its resistances (randomUniques.ts modResists), and Aura
  // Enchanted bears one of D2's auras (monsterAuras.ts), HOR-455.
};

/** The element Fire, Cold and Lightning Enchanted add to every hit. */
const ENCHANTED: Record<string, Element> = { fire: 'fire', cold: 'cold', lightning: 'lightning' };
/**
 * monstats' median swing, (A1MinD + A1MaxD) / 2 over its 440 monsters with one: 85% of monlvl.txt's L-DM at the
 * monster's level on every difficulty.
 */
const MEDIAN_SWING = 85;
/**
 * What an Enchanted mod adds to a hit, as a share of the hit (HOR-412). D2 adds monumod.txt's constants' percent of
 * monlvl.txt's L-DM at the monster's level (MONSTERUNIQUE_UMod9/17/18, D2MOO MonsterUnique.cpp): a unique 66-100%, a
 * unique's minion nothing on Normal (monumod's minimum and maximum rows for it are both 0) and 33-50% on Nightmare and
 * Hell. Over a median swing of 85% of L-DM, a unique's fire is about its hit again (0.98) and a minion's none on Normal
 * and 0.49 of it on Nightmare and Hell. HOR-412 had taken Normal's maximum from Nightmare's row: 0.29 (HOR-2835).
 */
export const ENCHANT_SHARE = {
  unique: (66 + 100) / 2 / MEDIAN_SWING,
  minion: { normal: 0, nightmare: (33 + 50) / 2 / MEDIAN_SWING, hell: (33 + 50) / 2 / MEDIAN_SWING },
} satisfies { unique: number; minion: Record<Difficulty, number> };

/** The share of its hit an Enchanted mod adds for `e` on `difficulty` (ENCHANT_SHARE). */
export function enchantShare(e: Pick<Enemy, 'rank'>, difficulty: Difficulty) {
  return e.rank === 'normal' ? ENCHANT_SHARE.minion[difficulty] : ENCHANT_SHARE.unique;
}

/**
 * An act boss toughens with the acts run together (difficulty.ts monsterClock): its boss-sizing leans on it
 * (ACT_BOSS_LIFE), and its doom (stage.ts) is tuned on it. Every other monster goes by D2's `/players` instead
 * (difficulty.ts playersAt, HOR-453), which replaced this ramp over each act's own clock.
 */
const actBossScale = (world: World) => 1 + monsterClock(world) / 200;
/**
 * Whether a monster of `rank` takes D2's `/players` for its life and damage: every monster does, as in D2, but an act
 * boss off a Terror tier, who keeps his own toughening (actBossScale). On a tier he takes it too (HOR-1119): without it
 * a tier's elites gained ×4.5 life and +44% damage he didn't, and the gap grew with every tier past 10.
 */
const takesPlayers = (world: World, rank: EnemyRank) => rank !== 'actBoss' || !!world.terror;
/**
 * Whether a monster is a Terror tier's own act boss (HOR-8136): not a Pandemonium level's uber, Uber Tristram's or
 * Tristram's from Act I, which are sized on their own (terrorBalance.ts LEVELS_PLAYED).
 */
const tierActBoss = (world: World, rank: EnemyRank, stats: EnemyRank) => rank === 'actBoss' && stats === 'actBoss' && !!world.terror && !world.terror.uber && !world.terror.finale && !world.tristram;
/**
 * The life a monster of `rank` comes with on top of its D2 life: its act's `/players`, an act boss's own toughening; a
 * tier's act boss his own players past tier 100 (difficulty.ts tierBossPlayers, HOR-8136); and past tier 100 the tier's
 * curve over D2's tables (rules.ts tierLifeCurve, HOR-8337), in every mode a tier plays (the Pit, The Siege, Tools of
 * the Trade), but a Pandemonium level's and Uber Tristram's, sized on their own (terrorBalance.ts LEVELS_PLAYED).
 */
const lifeScale = (world: World, stats: EnemyRank, rank: EnemyRank = stats) =>
  (takesPlayers(world, stats) ? playersLife(tierActBoss(world, rank, stats) ? Math.max(playersAt(world), tierBossPlayers(world.terror!.tier)) : playersAt(world)) : actBossScale(world)) *
  (world.terror && !world.terror.uber && !world.terror.finale ? tierLifeCurve(world.terror.tier) : 1);

export interface SpawnOptions {
  rank?: EnemyRank;
  name?: string;
  heading?: { x: number; y: number };
  /** Draw with this look (a super unique's colours) when it's loaded. */
  look?: string | null;
  mods?: string[];
  leader?: Enemy;
  /** Climbs out of the ground (raised dead) instead of walking in. */
  rise?: boolean;
  /** A super unique: it meets the hero's level as an act boss does (meetHerLevel). */
  superUnique?: boolean;
  /**
   * An act boss's life as this kind's would be in its place (the training ground's boss dummy, HOR-3185: Baal's at the
   * tier, for what goes by a share of its life, as Crushing Blow does).
   */
  sizedAs?: EnemyKind;
  /**
   * Its numbers an act boss's (HOR-406: the Diablo Clone, `sizedAs` the act's own boss): his life, level, hit share and
   * the tier's act balance, its rank (a super unique's) for all else, so its death clears nothing.
   */
  statsAs?: 'actBoss';
  /** Its monster level in a Terror tier, in place of the tier's (HOR-406: the Diablo Clone's, D2's 110 at the least). */
  tierLevel?: number;
  /** The act whose boss balance its act boss's numbers take, in place of the run's (HOR-6185: each Prime Evil his own). */
  balanceAct?: number;
}

/** A tier's scaling (tierScale) with its act's balance on top (terrorBalance.ts). */
/**
 * Monsters of a Pandemonium level that take another monstats row's resistances, by level and Id: their life, damage, art
 * and AI stay their own. The Furnace of Pain's (HOR-6202; the owner, 4 Nov: "Ok to sorc fix on Furnace"): D2's
 * megademon6 resists every element at 145 and physical at 50, past any curse or aura, and is a quarter of its waves; a
 * hero of spells alone never hurt one, and as they gathered round her, never met Izual and died again and again. They
 * resist as Act IV's own Pit Lord does (megademon2: immune to fire alone). Here, not in acts/pandemonium.ts, which the
 * extraction reads: a change there makes every player extract the levels' tiles and automap again (partsPins.test.ts).
 */
export const UBER_RESISTS_AS: Partial<Record<UberLevel, Readonly<Record<string, string>>>> = { furnace: { megademon6: 'megademon2' } };

const balanced = (scale: ReturnType<typeof tierScale>, balance: TierBalance) => ({ ...scale, life: scale.life * balance.life, damage: scale.damage * balance.damage });

export function spawnEnemy(world: World, kind: EnemyKind, x: number, y: number, options: SpawnOptions = {}) {
  // In Tristram's map (HOR-2032), on its streets: a pack's members spread round a spot by its walls, a raised Carver.
  if (world.walls) ({ x, y } = world.walls.nearestOpen(x, y));
  const type = monsterType(kind);
  const rank = options.rank ?? (type.behaviour === 'prop' ? 'breakable' : 'normal');
  // What its numbers go by: its rank, or an act boss's (statsAs).
  const stats = options.statsAs ?? rank;
  const table = type.look ? ELITE.d2 : ELITE.fallback;
  const elite = stats === 'champion' || stats === 'boss' || stats === 'actBoss' ? table[stats] : null;
  const scaled = rank !== 'breakable';
  const mods = options.mods ?? [];
  // A unique's or champion's minions; what a nest or maggot brings forth is ordinary.
  // D2 gives elites a smaller share of extra life on Nightmare and Hell, whose monsters have so much more already.
  const tier = DIFFICULTY[world.difficulty];
  const minion = options.leader && options.leader.rank !== 'normal' ? MINION_LIFE * tier.minionLife : 1;
  const eliteShare = stats === 'champion' ? tier.championLife : stats === 'boss' ? tier.uniqueLife : 1;
  const questBoss = stats === 'boss' && (type.boss || BOSS_SIZED.has(type.id));
  const eliteLife = (questBoss ? QUEST_BOSS_LIFE : (elite?.life ?? 1)) * eliteShare;
  // An act boss is boss-sized from its Normal life, then takes its own Nightmare/Hell gain in full.
  // A run continued past Baal meets it with a full build (CONTINUED_BOSS), a fresh Nightmare or Hell run with her kit
  // (FRESH_HARD_BOSS, HOR-530).
  const bossLife = continuedRun(world) ? CONTINUED_BOSS.life : world.difficulty !== 'normal' ? FRESH_HARD_BOSS.life : 1;
  const sized = options.sizedAs ? monsterType(options.sizedAs) : type;
  const base = stats === 'actBoss' && type.look ? sized.life * ACT_BOSS_LIFE * bossLife : type.life * eliteLife;
  const modLife = mods.reduce((n, mod) => n * (MODS[mod]?.life ?? 1), 1);
  const toughness = scaled ? lifeScale(world, stats, rank) : 1;
  // D2's `/players` for its experience, and on Nightmare and Hell its damage (HOR-453); an act boss has its own rules,
  // but on a Terror tier takes its damage as every monster does (HOR-1119), his experience as it was.
  const players = scaled && takesPlayers(world, stats) ? playersAt(world) : 1;
  const xpPlayers = stats === 'actBoss' ? 1 : players;
  // The Secret Cow Level's herd at the farm's monster level (HOR-375): D2's monlvl.txt life, damage and experience there.
  // A Terror tier's monsters at its monster level, its act boss at his (HOR-558, terror.ts), likewise; the Cow tier's
  // herd too, not by the farm's rule. Each act's, and the Cow tier's, at the same mean life and damage (HOR-872,
  // terrorBalance.ts).
  const terrorRun = world.terror;
  const farm = scaled && !terrorRun && world.farmLevel && type.hardLevel > 0 ? farmScale(world.difficulty, type.hardLevel, world.farmLevel) : null;
  const tierLevelOf = scaled && terrorRun && sized.hardLevel > 0 ? tierScale(sized.hardLevel, options.tierLevel ?? (stats === 'actBoss' ? tierBossLevel(terrorRun.tier) : terrorRun.level)) : null;
  // Tristram from a tier's Act I (HOR-2230) is balanced as Act I, its monsters Act I's own; the Cow tier as its own.
  const terror = tierLevelOf
    ? balanced(tierLevelOf, stats === 'actBoss' ? tierBossBalance(options.balanceAct ?? world.act) : tierBalance(world.act, !!world.farm && !world.tristram, terrorRun?.uber, !!terrorRun?.finale))
    : null;
  const climb = farm ?? terror;
  // Tools of the Trade's handicap of +% life (HOR-8111, craftRun.ts), on every monster of its run.
  const life = scaled ? base * toughness * minion * modLife * (climb?.life ?? 1) * craftLife(world) : type.life;

  // D2 art from the act's loaded looks (a super unique's own colours, else its kind's), else units.json, else a shape.
  let look = options.look ?? type.look;
  let anims = world.monsters.anims(look);
  if (!anims && look !== type.look) anims = world.monsters.anims((look = type.look));
  if (!anims) look = null;
  // A super unique that came before both its looks: dress puts it in its own colours, not its kind's (HOR-633).
  const dressAs = !anims && options.look && options.look !== type.look ? options.look : undefined;
  // Its own look isn't in: its kind's stand-in draws it, once that's come (art.ts standIns), else its shape.
  if (!anims && type.look) world.art.standIns(type.art);
  // (A Prime Evil on a phone casts with his first attack's frames: bestiary.ts primeAnims, HOR-6842.)
  const set: AnimSet | null = (anims && primeAnims(kind, anims)) ?? world.art.anims[type.art] ?? null;
  const pose = set?.WL ?? set?.NU ?? null;
  const placeholderTint = rank === 'actBoss' ? type.tint : (elite?.tint ?? type.tint);
  const tint = pose ? (rank === 'champion' || rank === 'boss' ? SPRITE_TINT[rank] : 0xffffff) : placeholderTint;

  const sprite = new Sprite(pose ? pose.frames[0][0] : world.art.enemies[type.art]);
  if (pose) sprite.anchor.set(pose.anchorX, pose.anchorY);
  else sprite.anchor.set(0.5);
  sprite.tint = tint;
  sprite.scale.set(elite?.size ?? 1);
  sprite.position.set(x, y);
  sprite.zIndex = y;
  if (mods.includes('ghostly')) sprite.alpha = GHOSTLY_ALPHA;
  world.layer.addChild(sprite);

  // Nightmare and Hell hit harder: everything the monster deals goes through its might.
  // Monsters past Act I's levels hit for a share of it by their Normal level on Normal (hitShare, HOR-140, HOR-457); an
  // act boss for D2's share of the hero's life on the difficulty (actBossHitShare, HOR-170, HOR-178). On Nightmare and
  // Hell they hit in full, fresh run or continued: a run continued past Baal (HOR-383) brings the levels, stat points and
  // gear that beat the difficulty below, a fresh one her kit, which works at any level (HOR-490, HOR-530). An act boss
  // there takes D2's share of the life of a hero of its own level in a continued run. The Secret Cow Level's herd goes
  // by its farm level's.
  const past = continuedRun(world);
  const share =
    stats === 'actBoss'
      ? past
        ? actBossHitShare(type.hardLevel, type.hardLevel, type.damageGain, CONTINUED_TAKEN.damage)
        : actBossHitShare(type.level, type.hardLevel, type.damageGain, freshBossDamageShare(world.difficulty))
      : hitShare(world.difficulty, past, farm ? farm.level : type.level);
  // And its +% damage (HOR-8111).
  let might = (elite?.damage ?? 1) * type.damageGain * share * (climb?.damage ?? 1) * playersDamage(world.difficulty, players) * craftMight(world);
  let speed = type.speed * (elite?.speed ?? 1);
  let haste = 1;
  let resist = 1;
  // Extra Strong's and Berserker's +% damage, with an aura's Might or Fanaticism below: D2's damagepercent, one stat its
  // sources add to (not multiply), on its attacks' physical damage alone (`boost`): neither a skill missile's own damage
  // (fire) nor an element (elementalMight, HOR-971).
  let boost = 1;
  for (const mod of mods) {
    const m = MODS[mod];
    boost += (m?.might ?? 1) - 1;
    speed *= m?.speed ?? 1;
    haste *= m?.haste ?? 1;
    resist *= m?.resist ?? 1;
  }
  // HOR-455. A unique's or champion's mods raise its own resistances, never a minion's (randomUniques.ts modResists).
  // A Pandemonium level's monster may resist as another row does (UBER_RESISTS_AS, HOR-6202): the Furnace's Pit Lords
  // as Act IV's.
  const unique = !!elite && rank !== 'actBoss' && !options.leader;
  const resistsAs = terrorRun?.uber ? UBER_RESISTS_AS[terrorRun.uber]?.[kind] : undefined;
  const own = resistsAs ? monsterType(resistsAs) : type;
  const ownResists = own.resists ?? Object.fromEntries(own.immune.map((element) => [element, 100]));
  const resists = unique && mods.length ? modResists(ownResists, mods) : resistsAs ? ownResists : null;
  // Aura Enchanted: a unique bears an aura at its D2 level on the difficulty (monsterAuras.ts), Lord De Seis always
  // Fanaticism; its blows and its minions' take its Might or Fanaticism, as they stand in it. A D2 point of its damage on
  // the difficulty is what a D2 point of its hit is here: DAMAGE_PER_D2 at its hit share, and in a continued run the
  // jump in full. A fresh Nightmare or Hell run's monsters stand at Normal's level by the run's clock and
  // FRESH_HARD_LEAD (experience.ts experienceLevel), a share of D2's jump; its uniques' auras stand there too, at
  // Normal's point (phase-2 with HOR-530: at Hell's own levels, Might +140% and Conviction -75% in Act I's first
  // minutes, a fresh Hell's uniques dealt 35% of what she took there, main's 3%).
  const freshHard = world.difficulty !== 'normal' && !past && !climb;
  const eliteLevel = rank === 'boss' ? ELITE_LEVELS.unique : rank === 'champion' ? ELITE_LEVELS.champion : 0;
  // A Terror tier's at the tier's monster level (HOR-558).
  const d2Level = (world.terror ? world.terror.level : freshHard ? itemLevelAt(world.time / 60, 'normal') + FRESH_HARD_LEAD : type.hardLevel || type.level) + eliteLevel;
  const taken = world.difficulty === 'normal' || freshHard ? 1 : takenShares(world.difficulty, past).damage;
  const d2Point = DAMAGE_PER_D2 * share * SimMath.pow(type.damageGain, 1 - 1 / taken) * (climb?.damage ?? 1);
  // A Terror tier's aura (HOR-548) in place of its own, Lord De Seis's Fanaticism too.
  // Tools of the Trade's (HOR-8111): one of its handicaps' auras, drawn where it brought two.
  const fixedAura = ((world.craft ? craftAura(world) : world.terror && tierAura(world.terror.affixes)) || (options.name === 'Lord De Seis' ? 'fanaticism' : undefined)) as MonsterAuraId | undefined;
  const aura = unique && rank === 'boss' && mods.includes('aura') ? rollAura(d2Level, d2Point, fixedAura) : undefined;
  const standsIn = aura ?? options.leader?.aura;
  if (standsIn) {
    boost += auraMight(standsIn, !!aura) - 1;
    haste *= auraHaste(standsIn);
  }
  might *= boost;
  // An elite's own damage (a champion's ×1.5, a unique's ×1.25) is D2's champion damagepercent: physical damage alone,
  // like Extra Strong's, so its elements and a skill missile's own damage leave it out too (elementalMight, HOR-2834).
  const eliteBoost = table === ELITE.d2 && (stats === 'champion' || stats === 'boss') ? (elite?.damage ?? 1) : 1;
  // Mana Burn drains its Enchanted share of its own D2 hit a blow (MONSTERUNIQUE_UMod25_ManaSteal: monumod.txt's
  // constants of monlvl's damage, as the Enchanteds', ENCHANT_SHARE).
  const swing = (type.melee[0]?.damage ?? type.ranged[0]?.damage ?? 0) / DAMAGE_PER_D2;
  const manaBurn = mods.includes('manahit') ? enchantShare({ rank }, world.difficulty) * swing * type.damageGain * (climb?.damage ?? 1) : 0;
  // Lightning's charged bolts, Fire's blast and Cold's nova are D2's own at its level and of its life (combat.ts,
  // HOR-1241): its might, the life's jump standing in for a monster with no damage of its own, has no say. Nor has a
  // Terror tier's or the farm's damage ratio (HOR-1643): D2 casts them at the monster level it's set to, which carries
  // the climb already. But a Terror tier's blast is of its life as it stands, the act's or level's balance taken: a
  // Pandemonium level's Act IV and V monsters hold three to five times an act's life at a level, which the balance evens
  // for the horde, and their blasts were 4-5 times a plain tier's, most of what killed her there (HOR-6202); and an
  // act's alike (HOR-8320: Act IV's and V's blasts stood at 2.2 times Act I's at the same tier).
  const burstLevel = farm && world.farmLevel ? world.farmLevel.level + eliteLevel : d2Level;
  const burstLife = (type.life / LIFE_PER_HP) * (farm?.life ?? terror?.life ?? 1);
  const enchanted = enchantedBursts({ rank }) && mods.some((mod) => BURST_MODS.includes(mod)) ? { level: burstLevel, point: DAMAGE_PER_D2 * share, life: burstLife } : null;

  const enemy: Enemy = {
    kind,
    type,
    rank,
    name: options.name ?? (rank === 'champion' ? `${championTitle(mods)} ${type.name}` : null),
    mods,
    look,
    dressAs: dressAs ? dressAs : undefined,
    x,
    y,
    radius: type.radius * (elite?.size ?? 1),
    life,
    maxLife: life,
    toughness,
    d2Life: scaled ? (stats === 'actBoss' ? sized.life : type.life) * (climb?.life ?? 1) : type.life,
    level: farm ? farm.level : undefined,
    speed,
    might,
    damage: (type.melee[0]?.damage ?? type.ranged[0]?.damage ?? 0) * might,
    resist,
    haste,
    xp: type.xp * (elite?.xp ?? (options.leader?.rank === 'boss' ? UNIQUE_MINION_XP : 1)) * (climb?.xp ?? 1) * playersExperience(xpPlayers),
    resists: resists ? resists : undefined,
    aura: aura ? aura : undefined,
    manaBurn: manaBurn > 0 ? manaBurn : undefined,
    enchanted: enchanted ? enchanted : undefined,
    boost: boost * eliteBoost !== 1 ? boost * eliteBoost : undefined,
    heading: options.heading ?? null,
    swarm: options.heading ? true : undefined,
    tint,
    anims: set,
    mode: 'walk',
    anim: null,
    modeTime: 0,
    attack: null,
    skill: null,
    frame: -1,
    direction: 0,
    animTime: cosmeticRandom(),
    attackCooldown: 0,
    skillCooldown: type.behaviour === 'andariel' ? 2 : type.behaviour === 'egg' ? between(HATCH_AFTER) : simRandom() * 2,
    aiTime: 0,
    leader: options.leader ?? null,
    retiring: false,
    born: world.time,
    chilledFor: 0,
    hitFlash: 0,
    dead: false,
    sprite,
    // Every other field there from the start, unset (HOR-9403): set later in any order, a monster's fields made one of
    // 19 shapes to V8, and every read of a monster's x went the slow way. Unset is as missing to every reader, the
    // checksum's too (checksum.ts plainFields leaves out a field set to undefined); a field set later goes here as well.
    tauntedBy: undefined,
    opens: undefined,
    randomUnique: undefined,
    lift: undefined,
    blunted: undefined,
    aimKept: undefined,
    defenseLost: undefined,
    defenseCut: undefined,
    fallsAt: undefined,
    questHeld: undefined,
    holdsTill: undefined,
    missileKnocks: undefined,
    missileKnockedAt: undefined,
    lastHit: undefined,
    damageTaken: undefined,
    lowered: undefined,
    missilesSlowed: undefined,
    doom: undefined,
    summoned: undefined,
    vanish: undefined,
    treasure: undefined,
    noHeal: undefined,
    restInPeace: undefined,
    thief: undefined,
    krampus: undefined,
    clone: undefined,
    key: undefined,
    organ: undefined,
    prime: undefined,
    smith: undefined,
    uberMinion: undefined,
    noDrop: undefined,
    dummy: undefined,
    undying: undefined,
    ofWave: undefined,
    // Every field named, as the type holds it to (a new one left out is a compile error, not a slower game).
  } satisfies { [K in keyof Required<Enemy>]: Enemy[K] };
  if (rank === 'actBoss' || (rank === 'boss' && options.superUnique)) meetHerLevel(world, enemy);
  if (options.rise) rise(world, enemy);
  world.enemies.push(enemy);
  return enemy;
}

/** The share of D2's jump a fresh run's act boss hit took on `d` (TAKEN.damage, HOR-530): its damageGain's power. */
const freshBossDamageShare = (d: Difficulty) => (d === 'normal' ? 1 : TAKEN.damage[d]);

/**
 * An act boss or a super unique meets the hero's level (HOR-456, D2R's Terror Zone rule, experience.ts metLevel): its
 * life, damage and experience become monlvl.txt's at that level over its own, on the scale its level is read on (a
 * fresh run's Normal one, experienceLevel; a continued run's difficulty's). Its hit's share of the hero's life is taken
 * at that level too (actBossHitShare, difficulty.ts hitShare, HOR-457), as for a boss whose own level it were. Its monster level,
 * experience and drops go by it (Enemy.lift, experience.ts eliteLevels). A stand-in, with no D2 level, keeps its own.
 * On a fresh Normal run a super unique meets her level itself (experience.ts NORMAL_LEAD) and an act boss keeps its own,
 * as on live (phase-2's re-scope); on Nightmare and Hell, and past Baal, Terror Zones' +5. Its Enchanted bursts don't
 * rise with it (HOR-4167).
 */
export function meetHerLevel(world: World, e: Enemy) {
  if (!(e.type.level > 0)) return;
  const past = continuedRun(world);
  if (e.rank === 'actBoss' && world.difficulty === 'normal' && !past) return;
  const scale = past ? world.difficulty : 'normal';
  const own = experienceLevel(world, e);
  const lift = metLevel(own, world.player.level, scale, world.difficulty === 'normal' ? NORMAL_LEAD : TERROR_ZONE.lead) - own;
  if (lift <= 0) return;
  e.lift = lift;
  const { type } = e;
  const ratio = (stat: 'hp' | 'damage' | 'xp') => levelRatio(scale, stat, own, own + lift);
  const share =
    e.rank === 'actBoss'
      ? past
        ? actBossHitShare(type.hardLevel + lift, type.hardLevel + lift, type.damageGain, CONTINUED_TAKEN.damage) /
          actBossHitShare(type.hardLevel, type.hardLevel, type.damageGain, CONTINUED_TAKEN.damage)
        : actBossHitShare(type.level + lift, type.hardLevel + lift, type.damageGain, freshBossDamageShare(world.difficulty)) /
          actBossHitShare(type.level, type.hardLevel, type.damageGain, freshBossDamageShare(world.difficulty))
      : hitShare(world.difficulty, past, (e.level ?? type.level) + lift) / hitShare(world.difficulty, past, e.level ?? type.level);
  e.life = e.maxLife *= ratio('hp');
  e.might *= ratio('damage') * share;
  e.damage *= ratio('damage') * share;
  e.xp *= ratio('xp');
  // Its Enchanted bursts stay at its own level and life (HOR-4167): risen to hers, Rakanishu's charged bolts took 15% of
  // a level-15 hero's life each, twice those of the uniques around him, and Lightning Enchanted super uniques made a
  // third of Hardcore's deaths, Rakanishu's bolts alone 290 of 1,666.
}

/**
 * Whether `e` is drawn in its own D2 look: false for one that came while its look was still loading (or had failed), as
 * a stand-in or its placeholder shape (spawnEnemy).
 */
export function dressed(e: Pick<Enemy, 'look' | 'anims' | 'type'>) {
  return !e.type.look || (e.look !== null && !!(e.anims?.WL ?? e.anims?.NU));
}

/**
 * Puts `e`, which came before its art (an act boss past BOSS_ART_WAIT, stage.ts), in its own look once that's in
 * (HOR-698): the boss fights as himself rather than as his placeholder shape for the rest of the act. True once it is.
 */
export function dress(world: World, e: Enemy) {
  if (e.dead || dressed(e) || !e.type.look) return dressed(e);
  // A super unique's own colours first (HOR-633), else its kind's look.
  const looks = e.dressAs ? [e.dressAs, e.type.look] : [e.type.look];
  const look = looks.find((name) => {
    const set = world.monsters.anims(name);
    return !!(set?.WL ?? set?.NU);
  });
  if (!look) return false;
  const set = world.monsters.anims(look)!;
  const pose = (set.WL ?? set.NU)!;
  e.look = look;
  e.dressAs = undefined;
  e.anims = primeAnims(e.kind, set);
  // Krampus keeps the Blood Clan's own red (krampus.ts KRAMPUS_TINT).
  e.tint = e.krampus ? 0xffffff : e.rank === 'champion' || e.rank === 'boss' ? SPRITE_TINT[e.rank] : 0xffffff;
  // What it was playing was the stand-in's (or nothing): it walks on in its own frames. In a lockstep run it played by
  // its own look's timings all along (modeAnim, HOR-1650): the art comes in and its state is untouched, the same tick
  // whenever this machine's art arrives.
  if (!timedAlong(look)) {
    e.mode = 'walk';
    e.anim = null;
    e.attack = null;
    e.frame = -1;
    e.modeTime = 0;
  }
  e.sprite.texture = pose.frames[e.direction % pose.directions]?.[0] ?? pose.frames[0][0];
  e.sprite.anchor.set(pose.anchorX, pose.anchorY);
  e.sprite.tint = e.tint;
  return true;
}

function championTitle(mods: string[]) {
  if (mods.includes('fanatic')) return 'Fanatic';
  if (mods.includes('berserker')) return 'Berserker';
  if (mods.includes('ghostly')) return 'Ghostly';
  if (mods.includes('possessed')) return 'Possessed';
  return 'Champion';
}

/**
 * How far from the hero, in view radii, Tristram's map brings a monster in at its edge or a doorway (HOR-2032): short of
 * where the field takes one for left behind (field.ts LEFT_BEHIND), which would send it straight back out.
 */
const SPAWN_REACH = LEFT_BEHIND * 0.85;

/**
 * A point on the field's ring (reach.ts, HOR-3421: the same on every screen, and out of a wider view's sight), `extra`
 * past it, so monsters walk in from off-screen.
 */
export function offscreenPoint(world: World, angle = simRandom() * Math.PI * 2, extra = 40) {
  const r = spawnReach(world.view, angle) + extra;
  const at = { x: world.player.x + SimMath.cos(angle) * r, y: world.player.y + SimMath.sin(angle) * r };
  // In Tristram's map (HOR-2032) monsters come in at its edges and doorways, the nearest out of view to where they'd
  // have come from; one asked for nearer than that (a boss meeting her in view), on the street there.
  const walls = world.walls;
  if (!walls) return at;
  return extra >= 0 ? walls.spawnPoint(at, viewCentre(world), world.view.halfW, world.view.halfH, world.player, fieldRadius(world.view) * SPAWN_REACH) : walls.nearestOpen(at.x, at.y);
}

/** Plays one of a monster's monsounds.txt sounds (attack1, weapon1, hit, death, skill1…), or its fallback's. */
export function monsterSound(e: Enemy, event: string, options?: PlayOptions) {
  const sound = e.rank === 'boss' || e.rank === 'champion' ? e.type.uniqueSound : e.type.sound;
  if (sound) play(`mon.${sound}.${event}`, { ...options, at: e });
  else if (event === 'hit' || event === 'death') play(`${e.type.art}.${event}`, { ...options, at: e });
}

/**
 * D2's hit recovery: a hit of an eighth of its life or more knocks it into GH, interrupting whatever it was doing. True
 * when it did, for its hit's overlay (cosmetics.ts hitOverlay).
 */
export function staggerEnemy(e: Enemy, amount: number) {
  if (amount < e.maxLife / 8 || e.mode === 'rise' || e.mode === 'hit' || !modeAnim(e, 'GH')) return false;
  startAnim(e, 'hit', modeAnim(e, 'GH')!, e.direction);
  return true;
}

/**
 * D2's knockback (HOR-4876): the monster slides back in its get-hit, whatever it was doing, and a knock while it's in it
 * starts it again, as D2 1.14d puts a knocked-back monster into its knockback mode on each knock. True when it did.
 */
export function knockEnemy(e: Enemy) {
  if (e.thief || e.dummy || e.mode === 'rise' || !modeAnim(e, 'GH')) return false;
  startAnim(e, 'hit', modeAnim(e, 'GH')!, e.direction);
  return true;
}

/** This frame's standing props (barrels, urns and the scenery's containers), kept apart from world.grid; see updateEnemies. */
const props: Enemy[] = [];

export function updateEnemies(world: World, dt: number) {
  const { player, enemies, grid } = world;
  grid.clear();
  // Props stay out of the grid every skill, summon and area hit searches, so those pass over them (the hero kicks them
  // open, kick.ts); monsters still walk round them (separate).
  props.length = 0;
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.rank === 'breakable') props.push(e);
    else grid.insert(e);
  }

  // The field's radius (reach.ts, HOR-3421), not the screen's: what's left behind, backs off out of sight or runs to
  // catch up goes by it alike on every screen.
  const viewRadius = fieldRadius(world.view);

  const walls = world.walls;
  for (const e of enemies) {
    // The treasure thief runs his own course (HOR-2552, thief.ts ThiefChase), after every system has hit him.
    if (e.dead || e.thief) continue;
    // A training ground's dummy (HOR-3185) stands where it was put: no AI, no walk, never left behind.
    if (e.dummy) {
      standDummy(world, e, dt);
      continue;
    }
    // world.player is the hero, unless this monster went for her mercenary last time round (below).
    world.player = player;
    let dx = player.x - e.x;
    let dy = player.y - e.y;
    let d = SimMath.hypot(dx, dy) || 1;
    // Where it stood, for Tristram's map (HOR-2032): a charge, a leap or a blink that ends in a wall ends where it began.
    const fromX = e.x;
    const fromY = e.y;

    const behind = leftBehind(e, d, viewRadius, world.gather ? GATHER : LEFT_BEHIND);
    if (behind === 'drop') {
      e.dead = true;
      e.sprite.destroy();
      continue;
    }
    if (behind === 'return') {
      // At a random point on the ring round her, as a new pack comes (HOR-3433): mirrored through her onto her far side,
      // all a hero running one way left behind came back on one spot of her path, the field funnelled into one line.
      const p = offscreenPoint(world);
      e.x = p.x;
      e.y = p.y;
      continue;
    }
    if (e.rank === 'breakable') continue;

    e.chilledFor = Math.max(0, e.chilledFor - dt);
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.attackCooldown -= dt;
    e.skillCooldown -= dt;
    e.aiTime += dt;
    const slow = chillPace(e);
    if (e.type.aura) holyFreeze(world, e, d, dt);
    if (e.aura && !e.retiring) bearAura(world, e, d, dt);

    // The nearest of the hero, her mercenary and her summons is what it goes for (HOR-1680, HOR-5200): he or it stands
    // in for her while it chases, swings and shoots, so its blows land there.
    const merc = mercAim(world, e, d);
    if (merc) {
      world.player = merc;
      dx = merc.x - e.x;
      dy = merc.y - e.y;
      d = SimMath.hypot(dx, dy) || 1;
    }
    const steed = mounts.get(e);
    if (steed && ride(world, e, steed, dt * slow, dx, dy, d)) continue;
    if (e.anim) {
      lunge(world, e, dt * slow);
      if (e.anim) playMode(world, e, dt * slow * e.haste, SimMath.hypot(player.x - e.x, player.y - e.y));
    } else if (e.retiring) {
      // Its area is behind the player: it backs off, and is gone once out of sight (a nest or egg, which can't, at once).
      // One marked to fall in the act's last wave (stage.ts) waits out of sight for its turn instead: dropped here, it
      // left no experience gem and no kill (HOR-713).
      const out = d > viewRadius + RETIRE_MARGIN || !e.speed;
      if (out && e.fallsAt === undefined) {
        e.dead = true;
        e.sprite.destroy();
        continue;
      }
      if (!out) walk(world, e, -dx / d, -dy / d, e.speed * RETIRE_PACE * slow, dt);
    } else if (!(e.mods.includes('teleport') && blink(world, e, d))) think(world, e, dt, dx, dy, d, slow, viewRadius);
    // An egg that just hatched is gone.
    if (e.dead) continue;
    if (walls && walls.blocked(e.x, e.y)) {
      const back = walls.blocked(fromX, fromY) ? walls.nearestOpen(e.x, e.y) : { x: fromX, y: fromY };
      e.x = back.x;
      e.y = back.y;
    }

    e.sprite.position.set(e.x, e.y);
    e.sprite.zIndex = e.y;
    e.sprite.tint = e.hitFlash > 0 ? (e.anims ? HIT_FLASH_TINT : 0xffffff) : isChilled(e) ? CHILL_TINT : e.tint;
  }
  world.player = player;
  updateAuras(world);
  releaseAuras(world);
  holdInPrison(world);
}

/**
 * The monsters that go for a mercenary or a summon as for the hero (HOR-1680, HOR-5200): those that walk up and swing or
 * keep off and shoot, and the casters whose skills are missiles, which strike whoever they meet (Zakarum priests'
 * lightning, Fallen Shamans' fire: HOR-5250). The curse-givers, breathers, summoners and the Council keep to her for now,
 * as their skills reach into her own afflictions.
 */
const GOES_FOR_MERC = new Set<Behaviour>(['melee', 'ranged', 'hawk', 'leaper', 'charger', 'horde', 'priest', 'shaman']);

/**
 * The mercenary or summon `e` goes for, the nearest of them when nearer to it than the hero `d` away (D2's monsters go
 * for the nearest of the party; her summons' bodies since HOR-5200, summonBodies.ts): never an act boss, which keeps to
 * her as each boss's behaviour aims (docs/design/2026-10-21-mercenaries.md §6.2). Null: it goes for her.
 */
function mercAim(world: World, e: Enemy, d: number) {
  if (e.rank === 'actBoss' || !GOES_FOR_MERC.has(e.type.behaviour)) return null;
  const merc = world.merc?.standing ? world.merc.player : null;
  // A Taunt keeps it on who called it out (Enemy.tauntedBy), him or her, however near another stands.
  if (e.tauntedBy) return e.tauntedBy === merc ? merc : null;
  return nearestBody(world, e, d, merc);
}

function think(world: World, e: Enemy, dt: number, dx: number, dy: number, d: number, slow: number, viewRadius: number) {
  switch (e.type.behaviour) {
    case 'ranged':
      // A Misshapen holds its fire till it's hurt (bestiary.ts SHOT_ODDS): till then it walks up and claws.
      if (holdsFire(e)) {
        chase(world, e, dt, dx, dy, d, slow, viewRadius);
        tryMelee(world, e, d);
        return;
      }
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'shaman':
    case 'bloodRaven':
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'hawk':
      if (e.aiTime < 0) return walk(world, e, -dx / d, -dy / d, e.speed * slow, dt);
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      if (tryMelee(world, e, d)) e.aiTime = -(0.6 + simRandom() * 0.6);
      return;
    case 'nest':
      stand(e, dt, dx, dy);
      if (e.skillCooldown <= 0) layEgg(world, e);
      return;
    case 'andariel':
      if (e.skillCooldown <= 0 && d < ANDARIEL_SKILL_RANGE && andarielSkill(e, dx, dy)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'greaterMummy':
    case 'summoner':
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'priest':
      if (e.aiTime > 0 && heal(world, e)) return;
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'council':
      return council(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'spider':
      if (e.skillCooldown <= 0 && d > WEB_RANGE[0] && d < WEB_RANGE[1] && spinWeb(e, dx, dy)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'mephisto':
      if (e.skillCooldown <= 0 && d < MEPHISTO_RANGE && mephistoSkill(world, e, dx, dy)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'izual':
      if (e.skillCooldown <= 0 && d < IZUAL_NOVA_RANGE && castSkill(e, 'SC', 'frostNova', dx, dy, IZUAL_NOVA_REST)) return monsterSound(e, 'cast.frostnova');
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'knight':
      if (e.aiTime > 0 && d < CURSE_RANGE && world.afflictions.decrepify <= 0 && curse(world, e, dx, dy)) return;
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'breather':
      if (e.skillCooldown <= 0 && d < BREATH_RANGE && e.type.ranged.length && castSkill(e, 'S1', 'inferno', dx, dy, BREATH_REST)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'spitter':
      if (corpseSpitter(world, e, dt, dx, dy, d, slow)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'vileMother':
      if (e.aiTime > BIRTH_REST[0] && giveBirth(world, e, dx, dy)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'diablo':
      if (e.clone) geddonFalls(world, e);
      if (e.skillCooldown <= 0 && d < DIABLO_RANGE && diabloSkill(world, e, dx, dy, d)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'prison':
      return stand(e, dt, dx, dy);
    case 'imp':
      if (e.aiTime > IMP_BLINK_REST[0] && impBlink(world, e, dx, dy, d)) return;
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'curser':
      if (e.aiTime > WITCH_CURSE_REST[0] && witchCurse(e, dx, dy, d)) return;
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'mauler':
      if (e.skillCooldown <= 0 && d > MAUL_RANGE[0] && d < MAUL_RANGE[1] && deathMaul(e, dx, dy)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'horror':
      if (e.skillCooldown <= 0 && d < ARCTIC_RANGE && arcticBlast(e, dx, dy, 'A2')) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'nihlathak':
      if (d < NIHLATHAK_CROWDED && nihlathakBlink(world, e)) return;
      if (e.aiTime > 0 && d < CORPSE_REACH && corpseExplosion(world, e)) return;
      if (e.skillCooldown <= 0 && d < NIHLATHAK_ARCTIC_RANGE && arcticBlast(e, dx, dy, 'A1')) return;
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'ancient':
      if (ancientSkill(world, e, dx, dy, d)) return;
      if (!e.type.melee.length) return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'tentacle':
      if (world.time > (submergeAt.get(e) ?? Infinity) && submerge(e)) return;
      stand(e, dt, dx, dy);
      tryMelee(world, e, d);
      return;
    case 'baal':
      if (baalBlink(world, e, d)) return;
      if (e.skillCooldown <= 0 && d < BAAL_RANGE && baalSkill(world, e, dx, dy)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'maggot':
      if (e.aiTime > LAY_REST[0] && maggotLay(world, e, dx, dy)) return;
      return keepDistance(world, e, dt, dx, dy, d, slow, viewRadius);
    case 'egg':
      stand(e, dt, dx, dy);
      if (e.skillCooldown <= 0 && d < HATCH_RANGE) hatch(world, e);
      return;
    case 'leaper':
      if (e.skillCooldown <= 0 && d > LEAP_RANGE[0] && d < LEAP_RANGE[1] && leap(world, e, dx, dy, d)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    case 'charger':
    case 'duriel':
    case 'siege':
    case 'horde': {
      const charge = CHARGE[e.type.behaviour];
      if (e.skillCooldown <= 0 && d > charge.range[0] && d < charge.range[1] && startCharge(e, dx, dy, d)) return;
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
      return;
    }
    default:
      chase(world, e, dt, dx, dy, d, slow, viewRadius);
      tryMelee(world, e, d);
  }
}

/**
 * Whether it keeps pace with the hero: act bosses and the named uniques and super uniques that come for her. D2's random
 * uniques walk at their kind's pace (HOR-358): at the hero's, Hell's one every 22 s hounded a kiting level-1 hero
 * through Act I, ten of 28 falling there.
 */
export const keepsPace = (e: Enemy) => e.rank === 'actBoss' || (e.rank === 'boss' && !e.randomUnique);

/**
 * How fast `e` walks after the hero `d` away: its own pace, or a boss's that keeps pace with her (BOSS_PACE), never
 * from what Faster Run/Walk gives her while it's in view.
 */
export function chasePace(world: Pick<World, 'player'>, e: Enemy, d: number, viewRadius: number) {
  // Its Run within CHASE_RANGE, its walk farther off (runShare, HOR-458).
  const own = e.speed * runShare(e, d);
  if (!keepsPace(e)) return own;
  return Math.max(own, d > viewRadius ? world.player.speed * BOSS_CATCH_UP : BASE_SPEED * BOSS_PACE);
}

/** Walks at the player (or along a swarm's heading); bosses keep pace with the player, outrunning them off-screen. */
function chase(world: World, e: Enemy, dt: number, dx: number, dy: number, d: number, slow: number, viewRadius: number) {
  const base = chasePace(world, e, d, viewRadius);
  if (e.heading) walk(world, e, e.heading.x, e.heading.y, base * slow, dt);
  // Close enough to swing: stop and let the attack play rather than shoving into the player.
  else if (d > e.radius + world.player.radius) approach(world, e, dx, dy, d, base * slow, dt);
  else stand(e, dt, dx, dy);
}

/**
 * Walks at the hero: straight, in Tristram's map down its streets round its walls (HOR-2032, MapWalls.toward), and
 * elsewhere round the scenery's blocking props in its way (HOR-8154, World.aroundProps), as a D2 monster paths round
 * what stands between it and its target rather than pressing into it.
 */
function approach(world: World, e: Enemy, dx: number, dy: number, d: number, speed: number, dt: number) {
  const way = world.walls ? world.walls.toward(e.x, e.y, world.player, world.time) : world.aroundProps ? world.aroundProps(e, world.player) : { x: dx / d, y: dy / d };
  walk(world, e, way.x, way.y, speed, dt);
}

/**
 * Its pace chasing her from `d` over its walk: its Run over its Velocity within CHASE_RANGE, 1 farther off or on a
 * swarm's heading. A share of e.speed, so a champion's, a Fanatic's and a slow's still count.
 */
export function runShare(e: Pick<Enemy, 'type' | 'heading'>, d: number) {
  return d <= CHASE_RANGE && !e.heading && e.type.speed > 0 ? e.type.chaseSpeed / e.type.speed : 1;
}

/** Ranged monsters hold a distance, shoot, and swing only when cornered; shamans and Blood Raven also raise the dead. */
function keepDistance(world: World, e: Enemy, dt: number, dx: number, dy: number, d: number, slow: number, viewRadius: number) {
  const { behaviour } = e.type;
  if (behaviour === 'shaman' && e.skillCooldown <= 0 && raiseFallen(world, e)) return;
  if (behaviour === 'bloodRaven' && e.aiTime > RAVEN_RAISE_EVERY && raiseZombies(world, e, dx, dy)) return;
  if (behaviour === 'greaterMummy' && e.aiTime > MUMMY_RAISE_REST && raiseUndead(world, e)) return;
  if (tryMelee(world, e, d)) return;
  const want = (behaviour === 'shaman' ? SHAMAN_DISTANCE : behaviour === 'greaterMummy' ? MUMMY_DISTANCE : RANGED_DISTANCE) + e.radius;
  if (e.skillCooldown <= 0 && d < want + 140 && e.type.ranged.length && shoot(world, e, dx, dy)) return;
  const pace = keepsPace(e) && d > viewRadius ? chasePace(world, e, d, viewRadius) : e.speed;
  if (d > want + 30) approach(world, e, dx, dy, d, pace * slow, dt);
  else if (d < want - 70) walk(world, e, -dx / d, -dy / d, e.speed * 0.8 * slow, dt);
  else stand(e, dt, dx, dy);
}

function walk(world: World, e: Enemy, ux: number, uy: number, speed: number, dt: number) {
  const walls = world.walls ?? null;
  if (walls) {
    // In Tristram's map (HOR-2032) a step into a wall slides along it, as the hero's does.
    const next = walls.slide(e.x, e.y, ux * speed * dt, uy * speed * dt);
    e.x = next.x;
    e.y = next.y;
  } else {
    e.x += ux * speed * dt;
    e.y += uy * speed * dt;
  }
  const before = walls && { x: e.x, y: e.y };
  // Act bosses shove through the horde instead of being jostled by it; swarms fly over it. Monsters backing off slip
  // through it: a horde closing in would otherwise hold them in view, and their look in memory, for minutes.
  if (e.rank !== 'actBoss' && !e.heading && !e.retiring) separate(world, e);
  // Never shoved into a wall.
  if (before && walls.blocked(e.x, e.y)) ({ x: e.x, y: e.y } = before);
  const anim = e.anims?.WL;
  if (!anim) return;
  e.direction = d2Direction(ux, uy, anim.directions);
  // Counted in frames of the walk, which move on with the floor it covers (walkFps).
  e.animTime += dt * walkFps(e, anim, ux * speed, uy * speed);
  e.sprite.texture = animFrame(anim, e.direction, e.animTime, 1);
}

/**
 * D2's walk cycle at a pace that keeps feet on the ground at this monster's (survivor-scaled) velocity (vx, vy) px a
 * second: its animdata.d2 rate at its monstats Velocity (subtiles a second), scaled by the floor it covers. Down the
 * screen a pixel is twice the floor it is sideways (sprites.ts floorSpeed), so the stride quickens walking that way.
 */
function walkFps(e: Enemy, anim: Anim, vx: number, vy: number) {
  if (!anim.fps || !e.type.velocity) return (WALK_FPS * SimMath.hypot(vx, vy)) / (e.speed || 1);
  return Math.min(anim.fps * 2, Math.max(8, (anim.fps * floorSpeed(vx, vy)) / e.type.velocity));
}

/**
 * A training ground's dummy (HOR-3185): its chill and hit flash run out, a hit that staggers it plays its flinch (GH,
 * staggerEnemy), and otherwise it stands on its neutral animation facing the hero.
 */
function standDummy(world: World, e: Enemy, dt: number) {
  e.chilledFor = Math.max(0, e.chilledFor - dt);
  e.hitFlash = Math.max(0, e.hitFlash - dt);
  const { player } = world;
  if (e.anim && e.mode === 'hit') playMode(world, e, dt, SimMath.hypot(player.x - e.x, player.y - e.y));
  else {
    e.anim = null;
    stand(e, dt, player.x - e.x, player.y - e.y);
  }
  e.sprite.position.set(e.x, e.y);
  e.sprite.zIndex = e.y;
  e.sprite.tint = e.hitFlash > 0 ? (e.anims ? HIT_FLASH_TINT : 0xffffff) : isChilled(e) ? CHILL_TINT : e.tint;
}

/** Faces the player on its neutral (NU) animation, or its walk's first frame. */
function stand(e: Enemy, dt: number, dx: number, dy: number) {
  const anim = e.anims?.NU ?? e.anims?.WL;
  if (!anim) return;
  e.direction = d2Direction(dx, dy, anim.directions);
  e.animTime += dt;
  e.sprite.texture = e.anims?.NU ? animFrame(anim, e.direction, e.animTime, anim.fps ?? D2_FPS) : anim.frames[e.direction][0];
}

function reach(world: World, e: Enemy) {
  return e.radius + world.player.radius + REACH + (e.type.behaviour === 'tentacle' ? TENTACLE_REACH : 0);
}

function tryMelee(world: World, e: Enemy, d: number) {
  if (!e.type.melee.length || e.attackCooldown > 0 || d > reach(world, e)) return false;
  // D2 rolls its AI's chance to swing each time it thinks (bestiary.ts MELEE_ODDS); one that doesn't circles or stalls
  // till it thinks again, an aidel later.
  if (e.type.meleeChance < 1 && simRandom() >= e.type.meleeChance) {
    e.attackCooldown = ATTACK_REST / e.haste;
    return false;
  }
  const attack = pick(e.type.melee);
  const anim = modeAnim(e, attack.mode);
  if (!anim) {
    // No D2 attack animation (fallback art): the hit lands on contact, as it always did.
    e.attackCooldown = ATTACK_COOLDOWN / e.haste;
    strike(world, e, attack);
    return true;
  }
  startAnim(e, 'attack', anim, facing(world, e, anim));
  e.attack = attack;
  attackSounds(e, attack.mode);
  return true;
}

/** Its AI's odds of shooting now, by how hurt it is (bestiary.ts SHOT_ODDS), or 1. */
function shotChance(e: Enemy) {
  const odds = e.type.shotOdds;
  if (!odds) return 1;
  return e.life < e.maxLife * odds.hurt ? odds.wounded : odds.healthy;
}

/** A monster that won't shoot as it is (a healthy Misshapen) fights hand to hand instead. */
const holdsFire = (e: Enemy) => shotChance(e) === 0 && e.type.melee.length > 0;

/** Starts a ranged attack: the missile leaves on the animation's missile frame. */
function shoot(world: World, e: Enemy, dx: number, dy: number) {
  // D2 rolls its AI's chance to shoot each time it may; one that doesn't waits till it thinks again.
  if (simRandom() >= shotChance(e)) {
    e.skillCooldown = ATTACK_REST / e.haste;
    return false;
  }
  let attack = e.type.behaviour === 'knight' ? knightShot(e.type.ranged) : pick(e.type.ranged);
  // Blood Raven looses fire arrows now and then.
  if (e.type.behaviour === 'bloodRaven' && simRandom() < 0.3 && world.monsters.missileInfo('raven2')) attack = { ...attack, missile: 'raven2' };
  e.skillCooldown = (SHOT_REST[0] + simRandom() * (SHOT_REST[1] - SHOT_REST[0])) / e.haste;
  const anim = modeAnim(e, attack.mode);
  if (!anim) {
    fire(world, e, attack, SimMath.atan2(dy, dx));
    return true;
  }
  startAnim(e, 'attack', anim, facing(world, e, anim));
  e.attack = attack;
  attackSounds(e, attack.mode);
  return true;
}

/** An Oblivion Knight's shot: a Bone Spirit now and then (BONE_SPIRIT_SHARE), else a poison skull. */
function knightShot(ranged: Attack[]) {
  const spirit = ranged.find((a) => a.missile === 'monbonespirit');
  const others = ranged.filter((a) => a !== spirit);
  if (!spirit || !others.length) return pick(ranged);
  return simRandom() < BONE_SPIRIT_SHARE ? spirit : pick(others);
}

function attackSounds(e: Enemy, mode: string) {
  const timing = e.type.soundTiming;
  const n = mode === 'A2' ? 2 : 1;
  const shout = timing?.[`attack${n}` as const];
  const swing = timing?.[`weapon${n}` as const];
  if (shout && cosmeticRandom() * 100 < shout.chance) monsterSound(e, `attack${n}`, { delay: shout.delay / D2_FPS });
  if (swing) monsterSound(e, `weapon${n}`, { delay: swing.delay / D2_FPS, volume: swing.volume });
}

/** The look a monster plays by: the one it wears, else the one it will (a super unique's colours, its kind's). */
const playedLook = (e: Enemy) => e.look ?? e.dressAs ?? e.type.look;

/**
 * The animation a monster plays `code` (A1, S1, GH...) by (HOR-1650, timings.ts timedAnim): the bank's own whenever
 * its art is in, as on main, so the bank's keeping and letting go of a look's modes sees what plays. In a lockstep run
 * (a replay's), where its art isn't in or is a stand-in's, one timed by the extraction's timings, so its blows land on
 * the same tick whatever this machine has loaded.
 */
export function modeAnim(e: Enemy, code: string): Anim | undefined {
  return timedAnim(playedLook(e), code, e.anims?.[code as keyof AnimSet], e, () => e.anims?.WL ?? e.anims?.NU ?? { frames: [[e.sprite.texture]], directions: 1, framesPerDirection: 1, anchorX: e.sprite.anchor.x, anchorY: e.sprite.anchor.y });
}

function startAnim(e: Enemy, mode: EnemyMode, anim: Anim, direction: number) {
  sequences.delete(e);
  lunges.delete(e);
  e.mode = mode;
  e.anim = anim;
  e.modeTime = 0;
  e.frame = -1;
  e.direction = direction;
  e.attack = null;
  e.skill = null;
}

function facing(world: World, e: Enemy, anim: Anim) {
  return d2Direction(world.player.x - e.x, world.player.y - e.y, anim.directions);
}

/** Plays the current mode's animation, firing its events (the hit, the missile, the skill) as their frames come. */
function playMode(world: World, e: Enemy, dt: number, d: number) {
  const anim = e.anim!;
  // A monseq.txt sequence plays its own run of the mode's frames (a maggot laying is the tail of its S1).
  const sequence = sequences.get(e);
  const n = sequence?.length ?? anim.framesPerDirection;
  const fps = anim.fps ?? D2_FPS;
  e.modeTime += dt;
  const frame = Math.min(n - 1, Math.floor(e.modeTime * fps));
  const events = sequence ? sequenceEvents(sequence) : eventFrames(anim);
  for (let f = e.frame + 1; f <= frame; f++) if (events.has(f)) onEvent(world, e, d);
  e.frame = frame;
  if (e.dead || e.anim !== anim) return;
  const shown = sequence ? sequence[frame] : e.mode === 'rise' && e.skill === 'reverse' ? n - 1 - frame : frame;
  // The frames it's drawn with may be another mode's or a stand-in's (modeAnim): never past their own last.
  const row = anim.frames[e.direction % anim.directions] ?? anim.frames[0];
  e.sprite.texture = row[Math.min(shown, row.length - 1)];
  if (e.modeTime * fps >= n) {
    // A charge runs its walk over and over until it arrives, a Whirlwind its spin until it's done (lunge() ends them).
    if ((e.skill === 'charge' || e.skill === 'whirl') && lunges.has(e)) {
      e.modeTime = 0;
      e.frame = -1;
      return;
    }
    // A Festering Appendage that has sunk back is gone; a Frenzied Ice Spawn that has burst falls.
    if (e.skill === 'submerge') {
      e.dead = true;
      e.sprite.destroy();
      return;
    }
    if (e.type.behaviour === 'suicide' && e.mode === 'attack') {
      damageEnemy(world, e, Infinity);
      return;
    }
    sequences.delete(e);
    const wasAttack = e.mode === 'attack';
    e.mode = 'walk';
    e.anim = null;
    e.attack = null;
    e.skill = null;
    if (wasAttack) e.attackCooldown = ATTACK_REST / e.haste;
  }
}

const eventCache = new WeakMap<Anim, Set<number>>();
/** A monseq.txt sequence does its thing halfway through (its event frames repeat within the run, so they can't say which). */
const sequenceEvents = (frames: number[]) => new Set([Math.floor(frames.length / 2)]);
/** Monsters playing a sequence rather than a whole mode, with its frames. */
const sequences = new WeakMap<Enemy, number[]>();

/** The frames an animation does something on: animdata.d2's attack, missile and skill events, or 60% through. */
function eventFrames(anim: Anim) {
  let frames = eventCache.get(anim);
  if (!frames) {
    frames = new Set(Object.entries(anim.events ?? {}).flatMap(([frame, event]) => (event === 1 || event === 2 || event === 4 ? [Number(frame)] : [])));
    if (!frames.size) frames.add(Math.floor(anim.framesPerDirection * 0.6));
    eventCache.set(anim, frames);
  }
  return frames;
}

function onEvent(world: World, e: Enemy, d: number) {
  if (e.mode === 'attack' && e.attack) {
    if (e.attack.missile) fire(world, e, e.attack, SimMath.atan2(world.player.y - e.y, world.player.x - e.x));
    // A swing only lands if you're still there when it connects.
    else if (d <= reach(world, e) + REACH_SLACK) strike(world, e, e.attack);
  } else if (e.mode === 'cast') castEvent(world, e);
}

/**
 * A melee hit: damage, its element, and its mods' extras (curse, chill). As in D2, the blow rolls once to be avoided
 * (dodged, blocked, slipped) and then lands or misses whole, its element and enchantments with it; only a blow that
 * lands is given back (the Paladin's Thorns). A shield blocks it on D2's chance (combat.ts blockHit).
 */
function strike(world: World, e: Enemy, attack: Attack) {
  const blow = attack.damage * e.might;
  // What struck her, for the death screen and the balance probe: never what struck her mercenary (HOR-1680).
  if (!world.player.hireling) {
    struckBy(e);
    if (PROBE) takenFrom(monsterLabel(e), e);
  }
  // D2's chance to hit first (defense.ts, HOR-5089, off for now): a miss lands nothing, its element and enchantments too.
  if (!monsterHits(world, e) || world.player.avoidHit?.(world, blow, e) || blockHit(world)) return;
  // Its element (a poison's damage a second too) goes through its might, as its blow does, but for its +% damage.
  const elemental = elementalMight(e);
  // A mercenary (HOR-1680) takes the blow and its elements, but none of the afflictions, which are the hero's.
  const merc = !!world.player.hireling;
  const extra = merc ? 0 : afflict(world, scaled(attack.effect, elemental));
  // Holy Fire's, Holy Freeze's and Holy Shock's bearer adds the aura's element to its blows (monsterAuras.ts, HOR-455),
  // and Mana Burn drains (playerAfflictions.ts burnMana).
  const aura = e.aura && auraBlow(e.aura);
  // Its parts land as one blow (combat.ts asBlow): what answers a blow on her answers it once (HOR-2581).
  asBlow('melee', () => {
    // Gear's Defense vs. Melee cuts its blow, as Defense vs. Missile does a missile's (HOR-1019).
    takeHit(world, blow * (world.player.meleeTaken ?? 1), true);
    if (extra) takeHit(world, extra, false, hitElement(attack.effect));
    // Enchanted monsters add their element to every hit, each resisted as its own, at D2's share (ENCHANT_SHARE) of its
    // hit before its +% damage.
    for (const mod of e.mods) if (ENCHANTED[mod]) takeHit(world, attack.damage * elemental * enchantShare(e, world.difficulty), false, ENCHANTED[mod]);
    if (aura) takeHit(world, aura.damage, false, aura.element);
  });
  if (merc) return;
  if (e.manaBurn) burnMana(world, e.manaBurn);
  hitMods(world, e.mods);
  world.player.onMeleeHit?.(world, e, blow);
  thornsBack(world, e);
}

function fire(world: World, e: Enemy, attack: Attack, angle: number) {
  const missile = attack.missile!;
  // A missile that carries the monster's damage deals it (an arrow, a Gloam's bolt); a skill's that carries none deals
  // only its own (an Oblivion Knight's skull its poison, his Bone Spirit its magic). Either way through its might, its
  // element included: a Gloam's lightning is a share of D2's past Act I's levels, as its swing is (hitShare). A skill's
  // own damage (missiles.txt SrcDam 0) and an element take no +% damage (Enemy.boost): D2's damagepercent raises a
  // weapon's physical damage (elementalMight).
  const { damage, effect } = shotHit(e, attack, missileDamage(world, missile, attack.damage));
  const nova = NOVA_MISSILES[missile];
  if (nova) {
    for (let i = 0; i < nova; i++) fireMissile(world, missile, e.x, e.y, angle + (i / nova) * Math.PI * 2, damage, effect, { mods: e.mods, by: e });
    return;
  }
  fireMissile(world, missile, e.x, e.y, angle, damage, effect, { mods: e.mods, owner: e });
  // Multiple Shots (HOR-455): a unique's shot comes with two more, at the ground a subtile either side of her (D2MOO
  // MonsterUnique.cpp sub_6FC6DA40, the mod's missile callback, which returns for a minion).
  if (e.mods.includes('multishot') && e.rank !== 'normal') {
    for (const aim of multishotAngles(e, world.player, angle)) fireMissile(world, missile, e.x, e.y, aim, damage, effect, { mods: e.mods, owner: e });
  }
}

/**
 * What a monster's elements and a skill missile's own damage go by: its might without its +% damage (Enemy.boost:
 * Extra Strong, Berserker, an aura's Might or Fanaticism, an elite's own ×1.5 or ×1.25 since HOR-2834), which D2 adds to
 * physical damage alone (damagepercent).
 * HOR-971: with it, a Burning Soul's or Gloam's bolt, all lightning, took an elite's mods on top of D2's hit. A plain
 * soul's is D2's share of her life (a continued Hell's 1,013 before her resistance, 13-37% of the harness's heroes'
 * life in Act IV), and at 0% lightning resistance or more she lives through one, as in D2. A Hell unique's minions in
 * its Might aura shot 2.7 times that, the unique with Extra Strong as well 4.6 times (a Berserker champion's 1.6 times
 * a champion's): one-shots past D2's at any resistance she could have.
 */
export const elementalMight = (e: Pick<Enemy, 'might' | 'boost'>) => e.might / (e.boost ?? 1);

/**
 * What a shot of `attack` from `e` carries (fire): the monster's blow (`carried`, monsterMissiles.ts missileDamage)
 * through its might and its element through its elementalMight, or a skill missile's own damage and element both
 * through its elementalMight.
 */
export function shotHit(e: Pick<Enemy, 'might' | 'boost'>, attack: Attack, carried: number) {
  const elemental = elementalMight(e);
  if (attack.ownDamage !== undefined) return { damage: attack.ownDamage * elemental, effect: scaled(missileEffect(attack.missile!), elemental) };
  return { damage: carried * e.might, effect: scaled(attack.effect, elemental) };
}

/** A D2 subtile across the floor, in world units (lighting.ts): where Multiple Shots' extra shots land beside her. */
const SUBTILE = 16 * Math.SQRT2;

/**
 * Multiple Shots' two extra shots from `from`, its first flying along `angle` at `to` (D2MOO sub_6FC6DA40): aimed at the
 * ground a subtile either side of the target, square to the shot.
 */
export function multishotAngles(from: { x: number; y: number }, to: { x: number; y: number }, angle: number) {
  const d = SimMath.hypot(to.x - from.x, to.y - from.y);
  return [-1, 1].map((side) => {
    if (d <= SUBTILE) return angle + side * 0.3;
    const x = to.x - SimMath.sin(angle) * SUBTILE * side;
    const y = to.y + SimMath.cos(angle) * SUBTILE * side;
    return SimMath.atan2(y - from.y, x - from.x);
  });
}

/** Fallen Shamans raise a dead Fallen nearby, playing their A2 over it; the corpse climbs back up its death. */
function raiseFallen(world: World, e: Enemy) {
  // Fallen Shamans raise on A2, Fetish Shamans on SC (Resurrect2).
  const mode = modeAnim(e, 'A2') ? 'A2' : 'SC';
  if (!raiseNearest(world, e, mode, RAISE_RANGE, (r) => r.type.family === e.type.family)) return false;
  e.skillCooldown = RAISE_REST;
  return true;
}

/** Greater Mummies (Radament) raise a skeleton, mummy or zombie that fell near them (Resurrect2, on SC). */
function raiseUndead(world: World, e: Enemy) {
  e.aiTime = 0;
  return raiseNearest(world, e, 'SC', MUMMY_RAISE_RANGE, (r) => r.type.undead);
}

/** Starts raising the nearest fresh corpse that `accepts` takes, playing `mode` over it. */
function raiseNearest(world: World, e: Enemy, mode: string, range: number, accepts: (r: Remains) => boolean) {
  let best: Remains | null = null;
  let bestD = range * range;
  for (const r of world.remains) {
    if (r.taken || r.type.behaviour !== 'melee' || world.time - r.at > RAISE_WINDOW || !accepts(r)) continue;
    // Not one whose look is on its way out (MonsterBank keeps only what its bodies and stragglers play).
    if (r.look && !(kept(world, r.look) && artIn(world, r.look))) continue;
    const d2 = (r.x - e.x) ** 2 + (r.y - e.y) ** 2;
    if (d2 < bestD) {
      best = r;
      bestD = d2;
    }
  }
  const anim = modeAnim(e, mode);
  if (!best || !anim) return false;
  best.taken = true;
  startAnim(e, 'cast', anim, d2Direction(best.x - e.x, best.y - e.y, anim.directions));
  e.skill = 'raise';
  raising.set(e, best);
  monsterSound(e, 'skill1');
  return true;
}

const raising = new WeakMap<Enemy, Remains>();

/** Blood Raven calls the dead up around her (her Nest skill on S1), Hungry Dead in Normal. */
function raiseZombies(world: World, e: Enemy, dx: number, dy: number) {
  const anim = modeAnim(e, 'S1');
  if (!anim || !e.type.spawns) return false;
  e.aiTime = 0;
  let standing = 0;
  for (const o of world.enemies) if (!o.dead && o.leader === e) standing++;
  if (standing >= RAVEN_ZOMBIES) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = 'summon';
  monsterSound(e, 'skill1');
  return true;
}

/**
 * Whether a monster's art is asked for and in (or it has none to wait for): nests and maggots don't lay what can't be
 * drawn, nor what's on its way out (Coldworm's maggots don't lay once the Far Oasis' eggs are behind).
 */
function loaded(world: World, kind: EnemyKind) {
  const look = monsterType(kind).look;
  return !look || (kept(world, look) && artIn(world, look));
}

/**
 * A nest's brood: one of Uber Diablo's demon holes' (HOR-6185, uberTristram.ts) gives no experience and drops nothing,
 * as D2 flags its pit lords (UNITFLAG_NOXP, UNITFLAG_NOTC).
 */
function broodOf(nest: Enemy, child: Enemy) {
  if (!nest.uberMinion) return;
  child.xp = 0;
  child.uberMinion = true;
  child.noDrop = true;
}

/** Nests lay crows on their S1. */
function layEgg(world: World, e: Enemy) {
  e.skillCooldown = NEST_REST;
  const spawns = e.type.spawns;
  if (!spawns || !loaded(world, spawns)) return;
  let brood = 0;
  for (const o of world.enemies) if (!o.dead && o.leader === e) brood++;
  if (brood >= NEST_BROOD) return;
  const anim = modeAnim(e, 'S1');
  if (!anim) {
    broodOf(e, spawnEnemy(world, spawns, e.x, e.y + 10, { leader: e }));
    return;
  }
  startAnim(e, 'cast', anim, 0);
  e.skill = 'lay';
}

/** Andariel's skills: her poison spray (SC, a cone of poison over several frames) and her poison nova (on A1). */
function andarielSkill(e: Enemy, dx: number, dy: number) {
  const spray = simRandom() < 0.55;
  const anim = spray ? modeAnim(e, 'SC') : modeAnim(e, 'A1');
  if (!anim) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = spray ? 'spray' : 'nova';
  e.skillCooldown = ANDARIEL_SKILL_REST[0] + simRandom() * (ANDARIEL_SKILL_REST[1] - ANDARIEL_SKILL_REST[0]);
  if (!spray) attackSounds(e, 'A1');
  return true;
}

/**
 * Sand Leapers leap at where you stand (Leap: their A1 carries them most of the way). Theirs is the Barbarian's Leap
 * (skills.txt), which only moves the leaper and knocks back where it lands: no bite comes with it, they bite once they're
 * there, as their AI rolls to (bestiary.ts MELEE_ODDS). Korlic leaps with his Leap Attack (a monseq.txt run of his S1),
 * landing his A1 `blow`.
 */
function leap(world: World, e: Enemy, dx: number, dy: number, d: number, mode = 'A1', frames?: number[], blow = false) {
  const anim = modeAnim(e, mode);
  const attack = e.type.melee.find((a) => a.mode === 'A1') ?? e.type.melee[0];
  if (!anim || !attack) return false;
  e.skillCooldown = between(LEAP_REST) / e.haste;
  startAnim(e, 'attack', anim, d2Direction(dx, dy, anim.directions));
  if (frames) sequences.set(e, frames);
  e.attack = blow ? attack : null;
  const time = LEAP_FRAMES / (anim.fps ?? D2_FPS);
  const distance = Math.max(0, d - reach(world, e) * 0.6);
  lunges.set(e, { vx: (dx / d) * (distance / time), vy: (dy / d) * (distance / time), left: time });
  attackSounds(e, 'A1');
  return true;
}

/**
 * A Claw Viper's SerpentCharge or Duriel's Charge: it rushes at you on its walk, quickened, and strikes once with A2 as
 * it arrives (or runs out of charge).
 */
function startCharge(e: Enemy, dx: number, dy: number, d: number) {
  const anim = modeAnim(e, 'WL');
  if (!anim || !e.type.melee.length) return false;
  const charge = CHARGE[e.type.behaviour as keyof typeof CHARGE];
  e.skillCooldown = between(charge.rest) / e.haste;
  const speed = Math.max(e.speed * charge.pace, BASE_SPEED * 1.5);
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = 'charge';
  lunges.set(e, { vx: (dx / d) * speed, vy: (dy / d) * speed, left: Math.min(charge.time, d / speed + 0.25) });
  monsterSound(e, 'attack1');
  return true;
}

/** Carries a leaping or charging monster along; a charge ends in its A2, its one strike. */
function lunge(world: World, e: Enemy, dt: number) {
  const move = lunges.get(e);
  if (!move) return;
  const step = Math.min(dt, move.left);
  move.left -= step;
  e.x += move.vx * step;
  e.y += move.vy * step;
  if (e.skill === 'whirl') return whirl(world, e, move, dt);
  if (e.skill !== 'charge') {
    if (move.left <= 0) lunges.delete(e);
    return;
  }
  // It bends toward you as it comes, as D2's charge homes in on its target.
  const { player } = world;
  const near = SimMath.hypot(player.x - e.x, player.y - e.y);
  const speed = SimMath.hypot(move.vx, move.vy);
  if (near > 1) {
    move.vx += ((player.x - e.x) / near) * speed * 2 * dt;
    move.vy += ((player.y - e.y) / near) * speed * 2 * dt;
    const scale = speed / (SimMath.hypot(move.vx, move.vy) || 1);
    move.vx *= scale;
    move.vy *= scale;
    if (e.anim) e.direction = d2Direction(move.vx, move.vy, e.anim.directions);
  }
  // The run itself hits nothing: D2's Charge and SerpentCharge (skills.txt srvdofunc 67) carry the monster to you at
  // +150% velocity and strike once as it arrives, the A2 below (HOR-384: it also struck as it ran into you, two blows a
  // charge, and Claw Vipers and Salamanders dealt a melee hero more than half of what he took in Act II).
  const arrived = near <= reach(world, e);
  if (!arrived && move.left > 0) return;
  lunges.delete(e);
  const smite = e.type.melee.find((a) => a.mode === 'A2') ?? e.type.melee[0];
  const anim = modeAnim(e, smite.mode);
  if (!anim) {
    e.mode = 'walk';
    e.anim = null;
    e.skill = null;
    return;
  }
  startAnim(e, 'attack', anim, facing(world, e, anim));
  e.attack = smite;
  attackSounds(e, smite.mode);
}

const lunges = new WeakMap<Enemy, { vx: number; vy: number; left: number }>();

/** Duriel's Holy Freeze: you're chilled while you stand in it, and its overlay turns under him. */
function holyFreeze(world: World, e: Enemy, d: number, dt: number) {
  if (d < HOLY_FREEZE_RADIUS + world.player.radius) {
    if (PROBE) slowedBy(`${monsterLabel(e)} Holy Freeze`);
    world.afflictions.chill = Math.max(world.afflictions.chill, HOLY_FREEZE_CHILL);
  }
  const anim = world.art.missiles[e.type.aura!];
  if (!anim) return;
  let shown = auras.get(world);
  if (!shown) auras.set(world, (shown = new Map()));
  let aura = shown.get(e);
  if (!aura) {
    const sprite = new Sprite(anim.frames[0][0]);
    sprite.anchor.set(anim.anchorX, anim.anchorY);
    sprite.blendMode = anim.blend;
    world.layer.addChild(sprite);
    shown.set(e, (aura = { sprite, time: 0 }));
  }
  aura.time += dt;
  aura.sprite.texture = missileFrame(anim, 0, aura.time);
  aura.sprite.position.set(e.x, e.y);
  // overlay.txt PreDraw: drawn behind its bearer.
  aura.sprite.zIndex = e.y - 0.5;
}

const auras = new WeakMap<World, Map<Enemy, { sprite: Sprite; time: number }>>();

/** Lets an aura go with its bearer. */
function updateAuras(world: World) {
  const shown = auras.get(world);
  if (!shown) return;
  for (const [e, aura] of shown) {
    if (!e.dead && !aura.sprite.destroyed) continue;
    if (!aura.sprite.destroyed) aura.sprite.destroy();
    shown.delete(e);
  }
}

/** Sand Maggots lay an egg now and then (MagottLay: the tail of their S1), while their eggs and young number few. */
function maggotLay(world: World, e: Enemy, dx: number, dy: number) {
  e.aiTime = -simRandom() * (LAY_REST[1] - LAY_REST[0]);
  const anim = modeAnim(e, 'S1');
  if (!anim || !e.type.spawns || !loaded(world, e.type.spawns)) return false;
  let brood = 0;
  let field = 0;
  for (const o of world.enemies) {
    if (o.dead || o.rank === 'breakable') continue;
    field++;
    if (o.leader === e) brood++;
  }
  if (brood >= MAGGOT_BROOD || field >= BROOD_FIELD_LIMIT) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  const frames = e.type.sequences.MagottLay;
  if (frames) sequences.set(e, frames);
  e.skill = 'lay';
  return true;
}

/** An egg hatches when you come near: its shell breaks (its DT) and the young crawl out. */
function hatch(world: World, e: Enemy) {
  const young = e.type.spawns;
  e.dead = true;
  monsterSound(e, 'death');
  spawnCorpse(world, e);
  e.sprite.destroy();
  if (!young || !loaded(world, young)) return;
  const { x, y } = e;
  // The young count toward their mother's brood, so she lays again only once they're dealt with.
  const mother = e.leader && !e.leader.dead ? e.leader : undefined;
  const count = Math.round(between(YOUNG));
  schedule(world, 9 / D2_FPS, () => {
    for (let i = 0; i < count; i++) spawnEnemy(world, young, x + (simRandom() - 0.5) * 24, y + (simRandom() - 0.5) * 16, { leader: mother });
  });
}

function castEvent(world: World, e: Enemy) {
  const { player } = world;
  switch (e.skill) {
    case 'raise': {
      const r = raising.get(e);
      if (r) revive(world, r);
      break;
    }
    case 'summon': {
      const kind = e.type.spawns!;
      // What it raises, lays or births may have gone from the bank since it began (its area left behind).
      if (!loaded(world, kind)) break;
      for (let i = 0; i < 2 + Math.floor(simRandom() * 2); i++) {
        const angle = simRandom() * Math.PI * 2;
        spawnEnemy(world, kind, e.x + SimMath.cos(angle) * 60, e.y + SimMath.sin(angle) * 40, { rise: true, leader: e });
      }
      break;
    }
    case 'lay':
      if (!loaded(world, e.type.spawns!)) break;
      broodOf(e, spawnEnemy(world, e.type.spawns!, e.x + (simRandom() - 0.5) * 30, e.y + 12, { leader: e }));
      break;
    case 'spray': {
      // Each of the spray's missile frames throws a couple of poison clouds into a cone at the player.
      const attack = e.type.ranged.find((a) => a.missile === 'andarielspray');
      if (!attack) break;
      const toward = SimMath.atan2(player.y - e.y, player.x - e.x);
      for (let i = 0; i < 2; i++) fire(world, e, attack, toward + (simRandom() - 0.5) * 0.9);
      break;
    }
    case 'heal': {
      const target = healing.get(e);
      if (!target || target.dead || target.noHeal) break;
      target.life = Math.min(target.maxLife, target.life + target.maxLife * HEAL_SHARE * selfHealShare(e, target));
      spawnMissile(world, 'healing', target.x, target.y, { follow: target, side: 'foe' });
      break;
    }
    case 'web':
      // The web reaches you if you're still within its throw when it's spun.
      if (SimMath.hypot(player.x - e.x, player.y - e.y) < WEB_RANGE[1] + 40) {
        if (PROBE) slowedBy(`${monsterLabel(e)} web`);
        world.afflictions.webbed = Math.max(world.afflictions.webbed ?? 0, WEB_SLOW);
      }
      break;
    case 'lightning':
    case 'bolt':
    case 'skull':
    case 'frost':
    case 'blizzard':
    case 'poison':
      mephistoCast(world, e, e.skill as MephistoSkill);
      break;
    case 'frostNova': {
      const n = NOVA_MISSILES.frostnova;
      const effect = scaled(IZUAL_NOVA, e.might);
      for (let i = 0; i < n; i++) fireMissile(world, 'frostnova', e.x, e.y, (i / n) * Math.PI * 2, 0, effect, { mods: e.mods, by: e });
      break;
    }
    case 'curse':
      if (SimMath.hypot(player.x - e.x, player.y - e.y) < CURSE_RANGE + 60) {
        if (PROBE) slowedBy(`${monsterLabel(e)} Decrepify`);
        cursePlayer(world, 'decrepify');
      }
      spawnMissile(world, 'curseeffectred', e.x, e.y, { follow: e, side: 'foe' });
      break;
    case 'inferno':
      breathe(world, e);
      break;
    case 'eat': {
      const meal = eating.get(e);
      eating.delete(e);
      if (!meal) break;
      // The corpse is gone into it (RegurgitatorEat's corpseexplosion): nothing more raises or eats it.
      if (meal.corpse && !meal.corpse.dead) {
        meal.corpse.dead = true;
        meal.corpse.sprite.destroy();
      }
      spitters.set(e, { ...spitterState(e), fed: true });
      break;
    }
    case 'birth':
      if (!loaded(world, e.type.spawns!)) break;
      for (let i = 0; i < BIRTH_YOUNG; i++) {
        spawnEnemy(world, e.type.spawns!, e.x + (simRandom() - 0.5) * 40, e.y + 10 + simRandom() * 10, { leader: e });
      }
      break;
    case 'diabLight':
    case 'diabFire':
    case 'diabWall':
    case 'diabCold':
    case 'diabPrison':
    case 'diabGeddon':
      diabloCast(world, e, e.skill as DiabloSkill);
      break;
    case 'blink':
      impTeleport(world, e);
      break;
    case 'witchCurse':
      if (SimMath.hypot(player.x - e.x, player.y - e.y) < WITCH_CURSE_RANGE + 40) cursePlayer(world);
      break;
    case 'maul': {
      // The spikes run under the ground and burst where you stood.
      const { x, y } = player;
      const damage = (e.type.melee[0]?.damage ?? 0) * e.might;
      schedule(world, MAUL_TRAVEL, () => fireMissile(world, 'death mauler', x, y, 0, damage, null, { speed: 0, life: 0.32, radius: MAUL_RADIUS, mods: e.mods, by: e }));
      break;
    }
    case 'arctic':
      arcticShards(world, e);
      break;
    case 'corpses':
      explodeCorpses(world, e);
      break;
    case 'shout':
      shout(world, e);
      break;
    case 'hoarfrost':
    case 'incineration':
    case 'manaRift':
    case 'tentacles':
    case 'effigy':
      baalCast(world, e, e.skill as BaalSkill);
      break;
    case 'nova': {
      const attack = e.type.ranged.find((a) => a.missile === 'andypoisonbolt');
      if (!attack) break;
      const damage = missileDamage(world, 'andypoisonbolt', attack.damage) * e.might;
      for (let i = 0; i < NOVA_BOLTS; i++) {
        fireMissile(world, 'andypoisonbolt', e.x, e.y, (i / NOVA_BOLTS) * Math.PI * 2, damage, scaled(attack.effect, e.might), { speed: 0.6, by: e });
      }
      break;
    }
  }
}

/**
 * Whether `caster`'s ZakarumHeal may take `o`, whatever its life (HOR-4056, D2MOO AiThink.cpp): a Council Member any
 * monster, himself too (AITHINK_TargetCallback_HighPriest checks no caster); a Zakarum priest only a Zealot or a Cantor
 * (MonType zakarum), never himself (AITHINK_TargetCallback_ZakarumPriest). Healing any monster, priests had kept a
 * champion pack of Specters near them in a tier's last wave full for a minute.
 */
export const healsOn = (caster: Pick<Enemy, 'type'>, o: Pick<Enemy, 'type'>) =>
  caster.type.family === 'councilmember' || (o !== caster && o.type.family === 'zakarum');

/** ZakarumHeal: a priest (or Council Member) heals the most hurt monster near it that it may (healsOn), playing S1. */
function heal(world: World, e: Enemy) {
  e.aiTime = -between(HEAL_REST);
  const anim = modeAnim(e, 'S1');
  if (!anim) return false;
  let target: Enemy | null = null;
  let lowest = e.type.family === 'councilmember' ? HEAL_UNDER.council : HEAL_UNDER.priest;
  world.grid.query(e.x, e.y, HEAL_RANGE, (o) => {
    // Not one the hero's Prevent Monster Heal has struck.
    if (o.dead || o.rank === 'breakable' || o.rank === 'actBoss' || o.retiring || o.noHeal || o.life / o.maxLife > lowest || !healsOn(e, o)) return;
    if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 > HEAL_RANGE * HEAL_RANGE) return;
    lowest = o.life / o.maxLife;
    target = o;
  });
  const hurt = target as Enemy | null;
  if (!hurt) return false;
  startAnim(e, 'cast', anim, d2Direction(hurt.x - e.x, hurt.y - e.y, anim.directions));
  e.skill = 'heal';
  healing.set(e, hurt);
  monsterSound(e, 'skill1');
  return true;
}

const healing = new WeakMap<Enemy, Enemy>();

/** How many times each Council Member has healed himself (selfHealShare). */
const selfHeals = new WeakMap<Enemy, number>();

/**
 * The share of HEAL_SHARE `caster`'s heal on `target` gives (HOR-4770): whole on another monster; on himself, half what
 * his last on himself gave (35%, 17.5%, 8.75%...). A lone Council Member out of a ranged hero's reach healed himself
 * 35% every 5-8 s and outlasted her (Maffer Dragonhand at Terror 15); halving, he always goes down. D2's heals himself
 * whole each time.
 */
function selfHealShare(caster: Enemy, target: Enemy) {
  if (caster !== target) return 1;
  const n = selfHeals.get(caster) ?? 0;
  selfHeals.set(caster, n + 1);
  return SimMath.pow(0.5, n);
}

/** Council Members engaged in melee with the hero (HOR-3966): they swing and don't heal till a disengage roll. */
const engaged = new WeakSet<Enemy>();
/** Seconds a Council Member still steps back from you, after a missed engage roll or a disengage. */
const steppingBack = new WeakMap<Enemy, number>();
export const councilEngaged = (e: Enemy) => engaged.has(e);

/**
 * The High Council (HOR-3966, D2 1.14d's HighPriest AI, read in D2MOO's AITHINK_Fn085_HighPriest): a Council Member
 * walks up to you, healing the hurt (himself too, healsOn) and shooting its lightning on the way as a priest does, and
 * now and then engages you from afar (COUNCIL_WALK_UP). In your reach it heals nothing: each time it thinks (an aidel,
 * ATTACK_REST) it engages you on its engage roll, else steps back. Engaged, it swings at you, looses its lightning now
 * and then when close, follows you out of reach, and never heals; each think it disengages on its disengage roll, and
 * steps back. Before, it kept its distance as the priests do and healed for good, so a lone Council Member at a Terror
 * tier's end outlasted heroes D2's would have fallen to: a melee one stops its heals there by closing in.
 */
function council(world: World, e: Enemy, dt: number, dx: number, dy: number, d: number, slow: number, viewRadius: number) {
  const back = steppingBack.get(e) ?? 0;
  if (back > 0) {
    steppingBack.set(e, back - dt);
    return walk(world, e, -dx / d, -dy / d, e.speed * slow, dt);
  }
  const aip = e.type.aip ?? COUNCIL_FALLBACK_AIP;
  const roll = (index: number) => simRandom() * 100 < aip[index - 1];
  const inReach = d <= reach(world, e);
  // It thinks an aidel after its last move, as tryMelee's swings go.
  const thinks = e.attackCooldown <= 0;
  const rest = () => (e.attackCooldown = ATTACK_REST / e.haste);
  const stepBack = () => {
    steppingBack.set(e, ATTACK_REST);
    rest();
  };
  if (engaged.has(e)) {
    if (thinks) {
      if (d < COUNCIL_CLOSE && e.type.ranged.length && roll(COUNCIL_AIP.lightning) && shoot(world, e, dx, dy)) return void rest();
      if (roll(COUNCIL_AIP.disengage)) {
        engaged.delete(e);
        return stepBack();
      }
      if (inReach && tryMelee(world, e, d)) return;
      rest();
    }
    return inReach ? stand(e, dt, dx, dy) : chase(world, e, dt, dx, dy, d, slow, viewRadius);
  }
  if (inReach) {
    if (!thinks) return stand(e, dt, dx, dy);
    if (!roll(COUNCIL_AIP.engage)) return stepBack();
    engaged.add(e);
    if (!tryMelee(world, e, d)) rest();
    return;
  }
  if (e.aiTime > 0 && heal(world, e)) return;
  const inRange = d < RANGED_DISTANCE + e.radius + 140 && e.type.ranged.length > 0;
  if (e.skillCooldown <= 0 && inRange && shoot(world, e, dx, dy)) return;
  // A think that neither heals nor shoots walks up on COUNCIL_WALK_UP of them and engages from afar on the rest; in its
  // lightning's range it shoots on aip5% of its thinks first, so only that share's rest is left to engage on.
  if (thinks) {
    rest();
    if (simRandom() >= COUNCIL_WALK_UP && (!inRange || !roll(COUNCIL_AIP.shoot))) engaged.add(e);
  }
  chase(world, e, dt, dx, dy, d, slow, viewRadius);
}

/** SpiderLay: a spider spins its web at you (A2), slowing you if you're still in reach as it lands. */
function spinWeb(e: Enemy, dx: number, dy: number) {
  const anim = modeAnim(e, 'A2');
  if (!anim) return false;
  e.skillCooldown = between(WEB_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = 'web';
  attackSounds(e, 'A2');
  return true;
}

/** Mephisto picks one of his skills and plays A2; it goes off on the animation's missile frame (mephistoCast). */
function mephistoSkill(world: World, e: Enemy, dx: number, dy: number) {
  const anim = modeAnim(e, 'A2');
  const ready = MEPHISTO_SKILLS.filter(([skill]) => world.monsters.missileInfo(MEPHISTO_MISSILE[skill]));
  if (!anim || !ready.length) return false;
  e.skillCooldown = between(MEPHISTO_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = weightedPick(ready);
  attackSounds(e, 'A2');
  return true;
}

/** Mephisto's skill going off on A2's missile frame, aimed where you stand. */
function mephistoCast(world: World, e: Enemy, skill: MephistoSkill) {
  const { player } = world;
  const toward = SimMath.atan2(player.y - e.y, player.x - e.x);
  const o = { mods: e.mods, by: e };
  switch (skill) {
    case 'lightning':
      // PrimeLightning: monsterlight, a bolt as fast as a glance, drawn in Lightning's pieces; it deals its own lightning.
      fireMissile(world, 'monsterlight', e.x, e.y, toward, 0, scaled(missileEffect('monsterlight'), e.might), o);
      break;
    case 'bolt':
      for (let i = 0; i < MEPHISTO_BOLTS; i++) {
        const angle = toward + (i / (MEPHISTO_BOLTS - 1) - 0.5) * BOLT_ARC;
        fireMissile(world, 'chargedbolt', e.x, e.y, angle, 0, scaled(MEPH_BOLT, e.might), o);
      }
      break;
    case 'skull':
      // MephistoMissile: his skull, with its own missiles.txt damage and cold.
      fireMissile(world, 'mephisto', e.x, e.y, toward, missileDamage(world, 'mephisto', 0) * e.might, scaled(missileEffect('mephisto'), e.might), o);
      break;
    case 'frost': {
      const n = NOVA_MISSILES.mephfrostnova;
      for (let i = 0; i < n; i++) fireMissile(world, 'mephfrostnova', e.x, e.y, toward + (i / n) * Math.PI * 2, 0, scaled(MEPH_FROST, e.might), o);
      break;
    }
    case 'blizzard': {
      // Shards fall where you stood as he cast, one after another (blizzard1 and blizzard4, as blizzardcenter spawns them).
      const { x, y } = player;
      for (let i = 0; i < BLIZZARD_SHARDS; i++) {
        schedule(world, (i / BLIZZARD_SHARDS) * BLIZZARD_TIME, () => {
          const r = Math.sqrt(simRandom()) * BLIZZARD_SPREAD;
          const a = simRandom() * Math.PI * 2;
          const shard = i % 3 === 2 ? 'blizzard4' : 'blizzard1';
          const effect = scaled(MEPH_SHARD, e.might);
          fireMissile(world, shard, x + SimMath.cos(a) * r, y + SimMath.sin(a) * r * 0.75, 0, 0, effect, { ...o, speed: 0, radius: BLIZZARD_RADIUS });
        });
      }
      break;
    }
    case 'poison':
      // PrimePoisonNova: a ring of poison clouds rolling out from him.
      for (let i = 0; i < POISON_NOVA_CLOUDS; i++) {
        const angle = toward + (i / POISON_NOVA_CLOUDS) * Math.PI * 2;
        fireMissile(world, 'primepoisoncloud', e.x, e.y, angle, 0, scaled(missileEffect('primepoisoncloud'), e.might), { ...o, speed: POISON_NOVA_PACE });
      }
      break;
  }
}

/** A hit effect made stronger by a monster's might (an elite's mods). */
function scaled(effect: HitEffect | null, might: number): HitEffect | null {
  return effect && { ...effect, damage: effect.damage * might };
}

/** Starts a skill that plays `mode` and goes off on its event frame (castEvent), resting `rest` seconds after. */
function castSkill(e: Enemy, mode: string, skill: string, dx: number, dy: number, rest: [number, number]) {
  const anim = modeAnim(e, mode);
  if (!anim) return false;
  e.skillCooldown = between(rest) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = skill;
  return true;
}

/** An Oblivion Knight curses you with Decrepify (S2, MonCurseCast's red flash on it). */
function curse(world: World, e: Enemy, dx: number, dy: number) {
  if (simRandom() >= CURSE_CHANCE) {
    e.aiTime = -ATTACK_REST;
    return false;
  }
  e.aiTime = -CURSE_TIMER[world.difficulty];
  const anim = modeAnim(e, 'S2');
  if (!anim) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = 'curse';
  monsterSound(e, 'cast.decrepify');
  return true;
}

interface SpitterState {
  /** It has eaten a corpse and has it to spit. */
  fed: boolean;
  /** The corpse it's walking to, and how long it has left to get there. */
  meal: Remains | null;
  hunt: number;
  /** Seconds left backing off after a spit. */
  escape: number;
}

const spitters = new WeakMap<Enemy, SpitterState>();
const eating = new WeakMap<Enemy, Remains>();
const spitterState = (e: Enemy): SpitterState => spitters.get(e) ?? { fed: false, meal: null, hunt: 0, escape: 0 };

/** A Corpse Spitter's AI (SPIT_EAT_REACH): true while it's busy with a corpse or a spit; false to walk up and hit. */
function corpseSpitter(world: World, e: Enemy, dt: number, dx: number, dy: number, d: number, slow: number) {
  const s = spitterState(e);
  spitters.set(e, s);
  if (s.escape > 0) {
    s.escape -= dt;
    walk(world, e, -dx / d, -dy / d, e.speed * slow, dt);
    return true;
  }
  const inReach = d <= reach(world, e);
  if (s.fed) {
    // Fed, it steps out of your reach before it spits (D2 escapes while in combat).
    if (inReach) {
      walk(world, e, -dx / d, -dy / d, e.speed * slow, dt);
      return true;
    }
    if (e.skillCooldown > 0 || d > RANGED_DISTANCE + 140 || !shoot(world, e, dx, dy)) return false;
    s.fed = false;
    s.escape = SPIT_ESCAPE;
    return true;
  }
  if (s.meal) {
    const meal = s.meal;
    s.hunt -= dt;
    if (meal.taken || s.hunt <= 0) {
      s.meal = null;
      return false;
    }
    const mx = meal.x - e.x;
    const my = meal.y - e.y;
    const md = SimMath.hypot(mx, my) || 1;
    if (md > SPIT_EAT_REACH) {
      walk(world, e, mx / md, my / md, e.speed * slow, dt);
      return true;
    }
    s.meal = null;
    const anim = modeAnim(e, 'S1');
    if (!anim) return false;
    meal.taken = true;
    startAnim(e, 'cast', anim, d2Direction(mx, my, anim.directions));
    e.skill = 'eat';
    eating.set(e, meal);
    monsterSound(e, 'skill1');
    return true;
  }
  // It thinks again an aidel on.
  if (e.aiTime < 0) return false;
  e.aiTime = -ATTACK_REST / e.haste;
  const meal = spitterMeal(world, e, inReach, simRandom(), simRandom());
  if (!meal) return false;
  s.meal = meal;
  s.hunt = SPIT_HUNT;
  return true;
}

/**
 * The corpse a Corpse Spitter goes to eat on this think, rolling `roll` and `roll2` against its AI (SPIT_EAT_REACH): the
 * nearest fresh soft (not undead) one within its smell distance, on its look-for-food-in-melee chance, or out of reach
 * on its look-for-food chance when it doesn't walk up; null otherwise.
 */
export function spitterMeal(world: Pick<World, 'remains' | 'time'>, e: Pick<Enemy, 'x' | 'y' | 'type'>, inReach: boolean, roll: number, roll2: number) {
  const aip = e.type.aip;
  if (!aip) return null;
  const [, , approach, look, lookInMelee] = aip.map((p) => p / 100);
  const goes = roll < lookInMelee || (!inReach && roll2 < (1 - approach) * look);
  if (!goes) return null;
  let best: Remains | null = null;
  let bestD = aip[5];
  for (const r of world.remains) {
    if (r.taken || r.type.undead || world.time - r.at > RAISE_WINDOW) continue;
    const subtiles = floorSpeed(r.x - e.x, r.y - e.y);
    if (subtiles < bestD) {
      best = r;
      bestD = subtiles;
    }
  }
  return best;
}

/**
 * What one flame of a Megademon's Inferno deals: fire alone, as D2's (HOR-1415). megademoninferno is no skill's missile
 * and has no SrcDamage (missiles.txt 1.14d), so D2 gives it its own fire and none of the monster's blow (D2Common
 * MISSILE_CalculateDamageData). A share of its swing stands in for that fire at its skill level, which D2's is more than
 * (HOR-202: 24-34 a flame at a Venom Lord's Sk1lvl 8), added to the missile's own; it used to come as physical. Being a
 * missile's own damage it goes by the monster's elementalMight: D2's +% damage (Extra Strong, a Might aura) raises
 * physical damage alone, and an Extra Strong unique's minions breathed twice a plain Venom Lord's.
 */
export function breathFlame(e: Pick<Enemy, 'type' | 'might' | 'boost'>): HitEffect | null {
  const attack = e.type.ranged[0];
  if (!attack?.missile) return null;
  const fire = (e.type.melee[0]?.damage ?? attack.damage) * BREATH_SHARE + (attack.effect?.type === 'fire' ? attack.effect.damage : 0);
  return { type: 'fire', damage: fire * elementalMight(e), duration: 0 };
}

/** A Megademon's Inferno: a gout of flames at you over half a second, following you as you move. */
function breathe(world: World, e: Enemy) {
  const missile = e.type.ranged[0]?.missile;
  const flame = breathFlame(e);
  if (!missile || !flame) return;
  // No NextHit (missiles.txt): each flame that reaches her strikes her, once (LastCollide), as D2's.
  for (let i = 0; i < BREATH_FLAMES; i++) {
    schedule(world, i * BREATH_EVERY, () => {
      if (e.dead) return;
      const toward = SimMath.atan2(world.player.y - e.y, world.player.x - e.x) + (simRandom() - 0.5) * BREATH_SPREAD;
      fireMissile(world, missile, e.x, e.y, toward, 0, flame, { mods: e.mods, life: 0.7, speed: 1.4, by: e });
    });
  }
}

/** A Vile Mother gives birth to her young (Nest: seq_vileres, on S1) while her brood is small and the field not full. */
function giveBirth(world: World, e: Enemy, dx: number, dy: number) {
  e.aiTime = -simRandom() * (BIRTH_REST[1] - BIRTH_REST[0]);
  const anim = modeAnim(e, 'S1');
  if (!anim || !e.type.spawns || !loaded(world, e.type.spawns)) return false;
  let brood = 0;
  let field = 0;
  for (const o of world.enemies) {
    if (o.dead || o.rank === 'breakable') continue;
    field++;
    if (o.leader === e) brood++;
  }
  if (brood >= VILE_BROOD || field >= BROOD_FIELD_LIMIT) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  const frames = e.type.sequences.Nest;
  if (frames) sequences.set(e, frames);
  e.skill = 'birth';
  monsterSound(e, 'skill1');
  return true;
}

/** Diablo picks one of his skills and plays its mode; it goes off on the mode's event frame (diabloCast). */
function diabloSkill(world: World, e: Enemy, dx: number, dy: number, d: number) {
  const ready = (e.clone ? CLONE_SKILLS : DIABLO_SKILLS).filter(([skill]) => {
    const { mode, missile } = DIABLO_SKILL[skill];
    if (!modeAnim(e, mode) || (missile && !world.monsters.missileInfo(missile))) return false;
    // His Armageddon once its rocks' art is in, and not again while it lasts.
    if (skill === 'diabGeddon') return (world.monsters.lockstep || GEDDON_MISSILES.every((name) => world.art.missiles[name])) && !geddons.has(e);
    if (skill === 'diabCold') return d < reach(world, e) + COLD_TOUCH_REACH;
    if (skill === 'diabPrison') {
      return d < PRISON_RANGE && !prisons.has(world) && world.time - (lastPrison.get(e) ?? -Infinity) > PRISON_REST && prisonLoaded(world, e);
    }
    return true;
  });
  if (!ready.length) return false;
  const skill = weightedPick(ready);
  const anim = modeAnim(e, DIABLO_SKILL[skill].mode)!;
  e.skillCooldown = between(DIABLO_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = skill;
  if (skill === 'diabPrison') {
    lastPrison.set(e, world.time);
    monsterSound(e, 'skill3');
  } else monsterSound(e, `cast.${DIABLO_SKILL[skill].skill}`);
  return true;
}

const lastPrison = new WeakMap<Enemy, number>();
const prisonLoaded = (world: World, e: Enemy) => e.type.summons.length > 0 && e.type.summons.every((kind) => loaded(world, kind));

/** Diablo's skill going off on its mode's event frame. */
function diabloCast(world: World, e: Enemy, skill: DiabloSkill) {
  const { player } = world;
  const toward = SimMath.atan2(player.y - e.y, player.x - e.x);
  const o = { mods: e.mods, by: e };
  switch (skill) {
    case 'diabLight': {
      // DiabLight: a hose of red lightning from his mouth, swept after you for as long as it lasts.
      const effect = scaled(HOSE, e.might);
      for (let i = 0; i < HOSE_BOLTS; i++) {
        schedule(world, (i / HOSE_BOLTS) * HOSE_TIME, () => {
          if (e.dead) return;
          const angle = SimMath.atan2(world.player.y - e.y, world.player.x - e.x) + (simRandom() - 0.5) * HOSE_SPREAD;
          fireMissile(world, 'diablight', e.x, e.y, angle, 0, effect, o);
        });
      }
      break;
    }
    case 'diabFire': {
      // DiabFire: a ring of fire rolling out from him.
      const effect = scaled(FIRE_NOVA, e.might);
      for (let i = 0; i < FIRE_NOVA_FLAMES; i++) {
        fireMissile(world, 'diabfire', e.x, e.y, toward + (i / FIRE_NOVA_FLAMES) * Math.PI * 2, 0, effect, { ...o, speed: FIRE_NOVA_PACE });
      }
      break;
    }
    case 'diabWall': {
      // DiabWall, his Firestorm: trails of flame snaking out at you, each flame burning where it's laid.
      const effect = scaled(FIRESTORM, e.might);
      const { x, y } = e;
      for (let t = 0; t < FIRESTORM_TRAILS; t++) {
        const angle = toward + (t / (FIRESTORM_TRAILS - 1) - 0.5) * 2 * FIRESTORM_FAN;
        const phase = simRandom() * Math.PI * 2;
        for (let i = 1, r = FIRESTORM_STEP; r <= FIRESTORM_REACH; i++, r += FIRESTORM_STEP) {
          const sway = SimMath.sin(phase + i * 0.7) * FIRESTORM_SWAY;
          const fx = x + SimMath.cos(angle) * r - SimMath.sin(angle) * sway;
          const fy = y + SimMath.sin(angle) * r + SimMath.cos(angle) * sway;
          schedule(world, i * FIRESTORM_PACE, () => fireMissile(world, 'diabwall', fx, fy, 0, 0, effect, { ...o, speed: 0, radius: FIRESTORM_RADIUS }));
        }
      }
      break;
    }
    case 'diabCold':
      // DiabCold: his touch chills you, if you're still in reach (a freeze, which D2 makes a chill on a player).
      if (SimMath.hypot(player.x - e.x, player.y - e.y) > reach(world, e) + COLD_TOUCH_REACH + REACH_SLACK) break;
      struckBy(e);
      if (PROBE) takenFrom(`${monsterLabel(e)} cold touch`, e);
      hurtPlayer(world, COLD_TOUCH_DAMAGE * e.might, false, 'cold');
      freezePlayer(world, COLD_TOUCH_FREEZE);
      break;
    case 'diabGeddon':
      // The Clone's Armageddon: the rocks start falling round him (geddonFalls).
      geddons.set(e, { until: world.time + GEDDON_TIME, next: world.time });
      break;
    case 'diabPrison': {
      // DiabPrison: the four pieces of bone rise around you, and hold you in.
      // Each piece where D2 raises it (HOR-920): together their art closes a ring round you.
      const spots = prisonSpots(player.x, player.y);
      const pieces = e.type.summons.map((kind, i) => {
        const spot = spots[i % spots.length];
        return spawnEnemy(world, kind, spot.x, spot.y, { rise: true, leader: e });
      });
      prisons.set(world, { x: player.x, y: player.y, until: world.time + PRISON_TIME, pieces });
      monsterSound(e, `cast.${DIABLO_SKILL.diabPrison.skill}`);
      break;
    }
  }
}

/** The Bone Prison standing around the player, if any. */
const prisons = new WeakMap<World, { x: number; y: number; until: number; pieces: Enemy[] }>();

/** The Clone's Armageddon while it lasts (HOR-406): till when, and its next rock. */
const geddons = new WeakMap<Enemy, { until: number; next: number }>();

/** His Armageddon's rocks, each falling from the upper right as Lord of Destruction's do, blasting where it lands. */
function geddonFalls(world: World, e: Enemy) {
  const g = geddons.get(e);
  if (!g) return;
  if (e.dead || world.time >= g.until) return void geddons.delete(e);
  while (g.next <= world.time) {
    g.next += GEDDON_ROCK;
    const { player } = world;
    const onHer = SimMath.hypot(player.x - e.x, player.y - e.y) < GEDDON_REACH && simRandom() < GEDDON_ON_HER;
    const x = onHer ? player.x + (simRandom() - 0.5) * 30 : e.x + (simRandom() - 0.5) * 2 * GEDDON_REACH;
    const y = onHer ? player.y + (simRandom() - 0.5) * 20 : e.y + (simRandom() - 0.5) * 1.36 * GEDDON_REACH;
    const fromY = y - 330;
    const fromX = x + (330 * 52) / 127;
    for (const name of ['diablogeddontail', 'diablogeddonrock']) {
      spawnMissile(world, name, fromX, fromY, { vx: (x - fromX) / GEDDON_FALL, vy: (y - fromY) / GEDDON_FALL, duration: GEDDON_FALL, z: y + 60, side: 'foe' });
    }
    const damage = GEDDON.damage * e.might;
    schedule(world, GEDDON_FALL, () => {
      spawnMissile(world, 'diablogeddonexplosion', x, y, { side: 'foe' });
      if (e.dead || SimMath.hypot(world.player.x - x, world.player.y - y) > GEDDON_BLAST) return;
      struckBy(e);
      if (PROBE) takenFrom(`${monsterLabel(e)} armageddon`, e);
      hurtPlayer(world, damage, false, 'fire');
    });
  }
}

/** Keeps the player inside a standing Bone Prison; once its time is up, what's left of it crumbles. */
function holdInPrison(world: World) {
  const prison = prisons.get(world);
  if (!prison) return;
  const standing = prison.pieces.filter((p) => !p.dead);
  if (!standing.length) return void prisons.delete(world);
  if (world.time >= prison.until) {
    for (const piece of standing) {
      piece.dead = true;
      monsterSound(piece, 'death');
      spawnCorpse(world, piece);
      piece.sprite.destroy();
    }
    return void prisons.delete(world);
  }
  const { player } = world;
  const dx = player.x - prison.x;
  const dy = player.y - prison.y;
  const d = SimMath.hypot(dx, dy);
  const room = PRISON_ROOM;
  if (d > room) {
    player.x = prison.x + (dx / d) * room;
    player.y = prison.y + (dy / d) * room;
  }
}


// ——— Act V ———

/** Imp Teleport: a Demon Imp vanishes (S1) and reappears somewhere else around you. */
function impBlink(world: World, e: Enemy, dx: number, dy: number, d: number) {
  e.aiTime = -simRandom() * (IMP_BLINK_REST[1] - IMP_BLINK_REST[0]);
  const anim = modeAnim(e, 'S1');
  if (!anim || d > fieldRadius(world.view)) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = 'blink';
  return true;
}

function impTeleport(world: World, e: Enemy) {
  if (PROBE) probeBlink(world, e);
  spawnMissile(world, 'imp teleport', e.x, e.y, { side: 'foe' });
  const angle = simRandom() * Math.PI * 2;
  const r = between(IMP_BLINK_TO);
  e.x = world.player.x + SimMath.cos(angle) * r;
  e.y = world.player.y + SimMath.sin(angle) * r * 0.75;
  spawnMissile(world, 'imp teleport', e.x, e.y, { side: 'foe' });
}

/** Who rides whom: a Siege Beast's imp sits on its back until the beast falls (stage.ts mounts it). */
const mounts = new WeakMap<Enemy, Enemy>();

export function mount(rider: Enemy, steed: Enemy) {
  mounts.set(rider, steed);
  rider.x = steed.x;
  rider.y = steed.y + 1;
}

/**
 * A rider keeps its seat on its beast's back, facing you and shooting while you're in sight; once the beast is gone
 * it jumps down and fights on its own. False when it's on foot.
 */
function ride(world: World, e: Enemy, steed: Enemy, dt: number, dx: number, dy: number, d: number) {
  if (steed.dead) {
    mounts.delete(e);
    return false;
  }
  e.x = steed.x;
  e.y = steed.y + 1;
  if (e.anim) playMode(world, e, dt * e.haste, d);
  else if (e.skillCooldown <= 0 && d < RIDER_RANGE && e.type.ranged.length) shoot(world, e, dx, dy);
  else stand(e, dt, dx, dy);
  if (e.dead) return true;
  e.sprite.position.set(e.x, e.y - RIDER_LIFT);
  e.sprite.zIndex = steed.y + 0.5;
  e.sprite.tint = e.hitFlash > 0 ? HIT_FLASH_TINT : isChilled(e) ? CHILL_TINT : e.tint;
  return true;
}

/** DeathMaul: a Death Mauler digs its claws into the ground (its monseq.txt run of A2); spikes burst out under you. */
function deathMaul(e: Enemy, dx: number, dy: number) {
  const anim = modeAnim(e, 'A2');
  if (!anim) return false;
  e.skillCooldown = between(MAUL_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  const frames = e.type.sequences.DeathMaul;
  if (frames) sequences.set(e, frames);
  e.skill = 'maul';
  attackSounds(e, 'A2');
  return true;
}

/** Horror Arctic Blast: a Frozen Horror's breath (A2) or Nihlathak's (A1), a cone of ice at you. */
function arcticBlast(e: Enemy, dx: number, dy: number, mode: string) {
  const anim = modeAnim(e, mode);
  if (!anim) return false;
  e.skillCooldown = between(ARCTIC_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  const frames = e.type.sequences['Horror Arctic Blast'];
  if (frames) sequences.set(e, frames);
  e.skill = 'arctic';
  attackSounds(e, mode);
  return true;
}

function arcticShards(world: World, e: Enemy) {
  const cold: HitEffect = { type: 'cold', damage: Math.max(12, (e.type.melee[0]?.damage ?? 30) * 0.6) * e.might, duration: 2.5 };
  for (let i = 0; i < ARCTIC_SHARDS; i++) {
    schedule(world, i * 0.05, () => {
      if (e.dead) return;
      const toward = SimMath.atan2(world.player.y - e.y, world.player.x - e.x);
      fireMissile(world, 'frozenhorror arcticblast1', e.x, e.y, toward + (simRandom() - 0.5) * ARCTIC_CONE, 0, cold, { life: 0.9, mods: e.mods, by: e });
    });
  }
}

/** Self-resurrect: a fallen Reanimated Horde climbs back up (S1) where it lies, unless its body is gone by then. */
const risen = new WeakSet<Enemy>();

function selfResurrect(world: World, e: Enemy, corpse: Remains['corpse']) {
  schedule(world, between(HORDE_RISE), () => {
    if (!corpse || !fresh(corpse) || !loaded(world, e.kind)) return;
    corpse.dead = true;
    corpse.sprite.destroy();
    const raised = spawnEnemy(world, e.kind, e.x, e.y, { look: e.look, rise: true });
    risen.add(raised);
  });
}

/** A Vile Witch's or Stygian Fury's Amplify Damage (S2): you take double physical damage for a while. */
function witchCurse(e: Enemy, dx: number, dy: number, d: number) {
  e.aiTime = -simRandom() * (WITCH_CURSE_REST[1] - WITCH_CURSE_REST[0]);
  const anim = modeAnim(e, 'S2');
  if (!anim || d > WITCH_CURSE_RANGE) return false;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  e.skill = 'witchCurse';
  return true;
}

/** Nihlathak teleports away (Imp Teleport, on A1) when you come too close. */
function nihlathakBlink(world: World, e: Enemy) {
  const ready = blinks.get(e) ?? 0;
  if (world.time < ready) return false;
  blinks.set(e, world.time + NIHLATHAK_BLINK_REST);
  spawnMissile(world, 'imp teleport', e.x, e.y, { side: 'foe' });
  const angle = simRandom() * Math.PI * 2;
  const r = between(NIHLATHAK_AWAY);
  e.x = world.player.x + SimMath.cos(angle) * r;
  e.y = world.player.y + SimMath.sin(angle) * r * 0.75;
  spawnMissile(world, 'imp teleport', e.x, e.y, { side: 'foe' });
  return true;
}

/** NihlathakCorpseExplosion: he bursts the bodies lying near you (A1). */
function corpseExplosion(world: World, e: Enemy) {
  e.aiTime = -between(CORPSE_REST);
  const anim = modeAnim(e, 'A1');
  if (!anim) return false;
  const { player } = world;
  const away = (c: Corpse) => SimMath.hypot(c.sprite.x - player.x, c.sprite.y - player.y);
  // Bodies, not the broken barrels and urns left lying about.
  // In a lockstep run a barrel broken while its picture had failed lies as items.json's numbers (HOR-8157, itemArt.ts
  // playedObject): that one's a prop too.
  const standIns = world.monsters?.lockstep ? [playedObject(world.art.items, 'barrel')?.OP, playedObject(world.art.items, 'urn')?.OP] : [];
  const props = new Set([world.art.anims.barrel?.OP, world.art.anims.urn?.OP, ...standIns]);
  const bodies = world.corpses
    .filter((c) => fresh(c) && !props.has(c.anim) && away(c) < CORPSE_NEAR)
    .sort((a, b) => away(a) - away(b))
    .slice(0, CORPSES_PER_CAST);
  if (!bodies.length) {
    e.aiTime = -0.5;
    return false;
  }
  startAnim(e, 'cast', anim, facing(world, e, anim));
  e.skill = 'corpses';
  exploding.set(e, bodies);
  return true;
}

const exploding = new WeakMap<Enemy, Corpse[]>();

function explodeCorpses(world: World, e: Enemy) {
  const { player } = world;
  for (const c of exploding.get(e) ?? []) {
    if (!fresh(c)) continue;
    const { x, y } = c.sprite;
    c.dead = true;
    c.sprite.destroy();
    spawnMissile(world, 'corpseexplosion', x, y, { side: 'foe' });
    play('nihlathak.corpseExplosion', { at: { x, y } });
    if (SimMath.hypot(player.x - x, player.y - y) > CORPSE_RADIUS + player.radius) continue;
    struckBy(e, 'Corpse Explosion');
    if (PROBE) takenFrom(`${monsterLabel(e)} corpse explosion`, e);
    hurtPlayer(world, (CORPSE_DAMAGE / 2) * e.might, true);
    hurtPlayer(world, (CORPSE_DAMAGE / 2) * e.might, false, 'fire');
  }
  exploding.delete(e);
}

/** An Ancient's skill: Talic's Whirlwind, Korlic's Leap Attack, Madawc's Shout. True when one starts. */
function ancientSkill(world: World, e: Enemy, dx: number, dy: number, d: number) {
  const runs = e.type.sequences;
  if (runs.Whirlwind) return e.skillCooldown <= 0 && d > WHIRL_RANGE[0] && d < WHIRL_RANGE[1] && whirlwind(e, dx, dy, d);
  if (runs['Leap Attack']) return e.skillCooldown <= 0 && d > LEAP_RANGE[0] && d < LEAP_RANGE[1] && leap(world, e, dx, dy, d, 'S1', runs['Leap Attack'], true);
  if (e.aiTime < SHOUT_REST[0] || !modeAnim(e, 'SC')) return false;
  e.aiTime = -simRandom() * (SHOUT_REST[1] - SHOUT_REST[0]);
  startAnim(e, 'cast', modeAnim(e, 'SC')!, d2Direction(dx, dy, modeAnim(e, 'SC')!.directions));
  e.skill = 'shout';
  return true;
}

/** Talic's Whirlwind: he spins at you (his monseq.txt run of A1, over and over), striking whatever he passes. */
function whirlwind(e: Enemy, dx: number, dy: number, d: number) {
  const anim = modeAnim(e, 'A1');
  if (!anim || !e.type.melee.length) return false;
  e.skillCooldown = between(WHIRL_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  sequences.set(e, e.type.sequences.Whirlwind);
  e.skill = 'whirl';
  const speed = Math.max(e.speed * 1.6, BASE_SPEED * 1.1);
  lunges.set(e, { vx: (dx / d) * speed, vy: (dy / d) * speed, left: WHIRL_TIME });
  whirls.set(e, 0);
  attackSounds(e, 'A1');
  return true;
}

/** Seconds of Whirlwind each spinner has turned, for its strikes and overlay. */
const whirls = new WeakMap<Enemy, number>();

function whirl(world: World, e: Enemy, move: { vx: number; vy: number; left: number }, dt: number) {
  const { player } = world;
  const spun = whirls.get(e) ?? 0;
  whirls.set(e, spun + dt);
  // It drifts toward you as it spins.
  const near = SimMath.hypot(player.x - e.x, player.y - e.y);
  const speed = SimMath.hypot(move.vx, move.vy);
  if (near > 1) {
    move.vx += ((player.x - e.x) / near) * speed * 1.2 * dt;
    move.vy += ((player.y - e.y) / near) * speed * 1.2 * dt;
    const scale = speed / (SimMath.hypot(move.vx, move.vy) || 1);
    move.vx *= scale;
    move.vy *= scale;
  }
  if (Math.floor((spun + dt) / WHIRL_HIT_EVERY) > Math.floor(spun / WHIRL_HIT_EVERY)) {
    if (near <= reach(world, e) + REACH_SLACK) strike(world, e, e.type.melee[0]);
    spawnMissile(world, 'whirlwind', e.x, e.y, { follow: e, side: 'foe' });
  }
  if (move.left > 0) return;
  lunges.delete(e);
  sequences.delete(e);
  e.mode = 'walk';
  e.anim = null;
  e.skill = null;
}

/** Madawc's Shout: the Ancients near him harden for a while, the shout's overlay on each. */
function shout(world: World, e: Enemy) {
  for (const o of world.enemies) {
    if (o.dead || o.type.behaviour !== 'ancient' || SimMath.hypot(o.x - e.x, o.y - e.y) > SHOUT_RANGE) continue;
    spawnMissile(world, 'shout', o.x, o.y, { follow: o, side: 'foe' });
    if (shouted.has(o)) continue;
    shouted.add(o);
    o.resist *= SHOUT_RESIST;
    schedule(world, SHOUT_TIME, () => {
      shouted.delete(o);
      o.resist /= SHOUT_RESIST;
    });
  }
}

const shouted = new WeakSet<Enemy>();

/** When each Festering Appendage sinks back. */
const submergeAt = new WeakMap<Enemy, number>();

/** A Festering Appendage sinks back into the ground: its S1 played backwards, and it's gone. */
function submerge(e: Enemy) {
  const anim = modeAnim(e, 'S1');
  if (!anim) {
    e.dead = true;
    e.sprite.destroy();
    return true;
  }
  startAnim(e, 'cast', anim, e.direction);
  sequences.set(e, [...Array(anim.framesPerDirection).keys()].reverse());
  e.skill = 'submerge';
  return true;
}

/** Baal's clones (Vile Effigy), by the Baal that cast them. */
const effigies = new WeakMap<Enemy, Enemy>();
const clones = new WeakSet<Enemy>();

/** Baal picks one of his skills and plays its mode; it goes off on the animation's event (baalCast). */
function baalSkill(world: World, e: Enemy, dx: number, dy: number) {
  const ready = BAAL_SKILLS.filter(([skill]) => {
    if (!modeAnim(e, BAAL_MODE[skill])) return false;
    const missile = BAAL_MISSILE[skill];
    if (missile) return !!world.monsters.missileInfo(missile);
    if (skill === 'tentacles') return !!e.type.spawns && loaded(world, e.type.spawns);
    const clone = effigies.get(e);
    return !clones.has(e) && (!clone || clone.dead) && e.life < e.maxLife * EFFIGY_BELOW;
  });
  if (!ready.length) return false;
  const skill = weightedPick(ready);
  const anim = modeAnim(e, BAAL_MODE[skill])!;
  e.skillCooldown = between(BAAL_REST) / e.haste;
  startAnim(e, 'cast', anim, d2Direction(dx, dy, anim.directions));
  // Mana Rift plays his monseq.txt run of S1.
  const frames = skill === 'manaRift' ? e.type.sequences['Baal Inferno'] : undefined;
  if (frames) sequences.set(e, frames);
  e.skill = skill;
  // monsounds: Skill1 is his missile cast, Skill2 his summoning, Skill3 his nova.
  if (skill === 'manaRift') monsterSound(e, 'skill1');
  else if (skill === 'tentacles' || skill === 'effigy') monsterSound(e, 'skill2');
  else if (skill === 'incineration') monsterSound(e, 'skill3');
  else attackSounds(e, 'A1');
  return true;
}

/** Baal's skill going off on its animation's event. */
function baalCast(world: World, e: Enemy, skill: BaalSkill) {
  const { player } = world;
  const toward = SimMath.atan2(player.y - e.y, player.x - e.x);
  const o = { mods: e.mods, by: e };
  switch (skill) {
    case 'hoarfrost':
      // Baal Cold Missiles: a ring of cold makers rolling out from him, each leaving a trail of frost.
      for (let i = 0; i < HOARFROST_SHARDS; i++) {
        if (!fireMissile(world, 'baal cold maker', e.x, e.y, toward + (i / HOARFROST_SHARDS) * Math.PI * 2, 0, scaled(BAAL_COLD, e.might), o)) break;
        frostTrail(world, world.hostiles[world.hostiles.length - 1]);
      }
      break;
    case 'incineration':
      // Baal Nova: a ring of fire.
      for (let i = 0; i < INCINERATION_BOLTS; i++) {
        fireMissile(world, 'baal nova', e.x, e.y, toward + (i / INCINERATION_BOLTS) * Math.PI * 2, 0, scaled(BAAL_FIRE, e.might), o);
      }
      break;
    case 'manaRift':
      // Baal Inferno: a stream of his purple bolts at you, aimed as each leaves.
      for (let i = 0; i < RIFT_BOLTS; i++) {
        schedule(world, i * RIFT_EVERY, () => {
          if (e.dead) return;
          const angle = SimMath.atan2(world.player.y - e.y, world.player.x - e.x) + (simRandom() - 0.5) * RIFT_SPREAD;
          // Its damage is magic (skills.txt Baal Inferno EType mag): no shield blocks it (HOR-1555).
          fireMissile(world, 'baal inferno', e.x, e.y, angle, BAAL_RIFT * e.might, null, { ...o, life: RIFT_LIFE, magic: true });
        });
      }
      break;
    case 'tentacles': {
      // Festering Appendages burst out of the ground around you.
      const count = Math.round(between(TENTACLES));
      for (let i = 0; i < count; i++) {
        const angle = (i / count + simRandom() * 0.2) * Math.PI * 2;
        const r = between(TENTACLE_RING);
        const t = spawnEnemy(world, e.type.spawns!, player.x + SimMath.cos(angle) * r, player.y + SimMath.sin(angle) * r * 0.75, { rank: 'boss', rise: true });
        t.life = t.maxLife = t.type.life * lifeScale(world, 'boss');
        t.tint = t.sprite.tint = 0xffffff;
        t.summoned = true;
        submergeAt.set(t, world.time + between(TENTACLE_TIME));
        monsterSound(t, 'skill1');
      }
      break;
    }
    case 'effigy': {
      // Vile Effigy: a second Baal steps out of a teleport's flash, as deadly but frailer, and vanishes when struck down.
      const angle = simRandom() * Math.PI * 2;
      const x = player.x + SimMath.cos(angle) * BAAL_BLINK_TO;
      const y = player.y + SimMath.sin(angle) * BAAL_BLINK_TO * 0.75;
      const clone = spawnEnemy(world, e.kind, x, y, { rank: 'boss', name: e.name ?? undefined, look: e.look });
      clone.life = clone.maxLife = e.maxLife * EFFIGY_LIFE;
      clone.tint = clone.sprite.tint = 0xffffff;
      clone.summoned = true;
      clone.vanish = 'baalclonedeath';
      clone.skillCooldown = 1;
      clones.add(clone);
      effigies.set(e, clone);
      spawnMissile(world, 'baalteleport', x, y, { side: 'foe' });
      play('missile.baalteleport.travel', { at: { x, y } });
      play('taunt.baal', { delay: 0.3 });
      break;
    }
  }
}

/** A Hoarfrost cold maker leaves a trail of frost behind it as it rolls. */
function frostTrail(world: World, m: World['hostiles'][number]) {
  if (m.dead) return;
  spawnMissile(world, 'baal cold trail', m.x, m.y, { direction: missileDirection(m.vx, m.vy, m.anim?.directions ?? 32), side: 'foe' });
  schedule(world, HOARFROST_TRAIL, () => frostTrail(world, m));
}

/** Baal Teleport: when you've drawn away, he vanishes in a flash and appears beside you. */
function baalBlink(world: World, e: Enemy, d: number) {
  let ready = blinks.get(e);
  if (ready === undefined) blinks.set(e, (ready = world.time + between(BAAL_BLINK_REST)));
  if (world.time < ready || d < BAAL_BLINK_FROM) return false;
  blinks.set(e, world.time + between(BAAL_BLINK_REST));
  spawnMissile(world, 'baalteleport', e.x, e.y, { side: 'foe' });
  const angle = simRandom() * Math.PI * 2;
  e.x = world.player.x + SimMath.cos(angle) * BAAL_BLINK_TO;
  e.y = world.player.y + SimMath.sin(angle) * BAAL_BLINK_TO * 0.75;
  spawnMissile(world, 'baalteleport', e.x, e.y, { side: 'foe' });
  play('missile.baalteleport.travel', { at: e });
  return true;
}

/** The teleport mod: now and then, a unique left far behind blinks to your side. */
function blink(world: World, e: Enemy, d: number) {
  let ready = blinks.get(e);
  if (ready === undefined) blinks.set(e, (ready = world.time + between(BLINK_REST)));
  if (world.time < ready || d < BLINK_FROM) return false;
  blinks.set(e, world.time + between(BLINK_REST));
  if (PROBE) probeBlink(world, e);
  const angle = simRandom() * Math.PI * 2;
  e.x = world.player.x + SimMath.cos(angle) * BLINK_TO;
  e.y = world.player.y + SimMath.sin(angle) * BLINK_TO;
  return true;
}

const blinks = new WeakMap<Enemy, number>();

/** Raises a dead monster where it fell: its corpse goes, and it climbs back up. */
export function revive(world: World, r: Remains) {
  // Its look went while the shaman cast: it stays down rather than rising as a stand-in.
  if (r.look && !artIn(world, r.look)) return;
  if (r.corpse && !r.corpse.dead) {
    r.corpse.dead = true;
    r.corpse.sprite.destroy();
  }
  const raised = spawnEnemy(world, r.type.id, r.x, r.y, { look: r.look, rise: true });
  monsterSound(raised, 'skill1');
}

/**
 * Raised dead climb out of the ground (S1: zombies, the Reanimated Horde rising again, Baal's tentacles coming up) or
 * play their death backwards (D2's resurrect).
 */
function rise(world: World, e: Enemy) {
  const climbs = /zombie/.test(e.type.family) || ['horde', 'tentacle', 'prison'].includes(e.type.behaviour);
  const climb = e.type.modes.includes('S1') && climbs ? modeAnim(e, 'S1') : undefined;
  const anim = climb ?? modeAnim(e, 'DT');
  if (!anim) return;
  startAnim(e, 'rise', anim, facing(world, e, anim));
  e.skill = climb ? 'climb' : 'reverse';
  e.sprite.texture = anim.frames[e.direction % anim.directions][climb ? 0 : anim.framesPerDirection - 1];
}

/**
 * Remembers a death a shaman could undo or a Corpse Spitter eat (any soft corpse: not undead); a fallen Reanimated Horde
 * gets back up by itself, once.
 */
export function addRemains(world: World, e: Enemy, corpse: Remains['corpse']) {
  if (e.type.behaviour === 'horde' && e.rank === 'normal' && !risen.has(e)) selfResurrect(world, e, corpse);
  if ((e.type.behaviour !== 'melee' && e.type.undead) || e.rank !== 'normal') return;
  const cutoff = world.time - RAISE_WINDOW;
  if (world.remains.length >= MAX_REMAINS || world.remains[0]?.at < cutoff) world.remains = world.remains.filter((r) => !r.taken && r.at >= cutoff);
  if (world.remains.length < MAX_REMAINS) world.remains.push({ type: e.type, look: e.look, x: e.x, y: e.y, at: world.time, corpse, taken: false });
}

/** Pushes a monster out of the ones (and the props) it overlaps, so the horde spreads instead of stacking. */
function separate(world: World, e: Enemy) {
  // The grid's cells round it in query's order, each monster in them as query gives it, in a loop of its own
  // (HOR-9403; HOR-8382 made it one callback): pushOut never separates another, nor searches the grid.
  const n = world.grid.listsNear(e.x, e.y, e.radius + MAX_RADIUS, nearCells);
  for (let i = 0; i < n; i++) for (const o of nearCells[i]) pushOut(e, o);
  for (const o of props) pushOut(e, o);
}
/** `separate`'s cells, made once. */
const nearCells: Enemy[][] = [];

function pushOut(e: Enemy, o: Enemy) {
  if (o === e || o.dead) return;
  const ox = e.x - o.x;
  const oy = e.y - o.y;
  const min = e.radius + o.radius;
  const d2 = ox * ox + oy * oy;
  if (d2 >= min * min) return;
  // A Siege Beast's rider sits on its back, not in its way: asked only of one that overlaps (HOR-9403: the map's lookup
  // for every monster near was a part of every separation's cost; either way a rider is left where it is).
  if (mounts.get(o) === e) return;
  if (d2 === 0) {
    e.x += simRandom() - 0.5;
    return;
  }
  const od = Math.sqrt(d2);
  const push = ((min - od) / od) * 0.5;
  e.x += ox * push;
  e.y += oy * push;
}

function pick<T>(list: T[]): T {
  return list[Math.floor(simRandom() * list.length)];
}

function between([min, max]: [number, number]) {
  return min + simRandom() * (max - min);
}

function weightedPick<T>(entries: [T, number][]): T {
  let roll = simRandom() * entries.reduce((n, [, w]) => n + w, 0);
  for (const [value, w] of entries) if ((roll -= w) < 0) return value;
  return entries[entries.length - 1][0];
}

