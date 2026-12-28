// Hits that can be critical strikes, and projectiles that can pierce on a chance: the Amazon's Critical Strike and
// Pierce, usable by any class. Gear's D2 hit properties (Deadly Strike, Crushing Blow, Open Wounds, Life Stolen, Attacker
// Takes Damage) act here too, and since HOR-171 the rest of what D2's attacks do to what they hit: blind, freeze, slow,
// flee, knockback, Ignore Target's Defense, Prevent Monster Heal, and the procs "on striking" and "on attack".
//
// fire() flies an ordinary shoot() projectile but does the hit test itself, in onFly (shoot's own is off: damage 0),
// so every hit can roll a critical strike, keep going on the Pierce chance and run onHit (explode, split, burn)
// without changing effects.ts. Its D2 missile art, impact explosion, hit overlay and hit sound behave as shoot()'s.
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { blind, freeze, isFrozen, poison, scare, slow } from './afflictions.ts';
import { play } from './audio.ts';
import { PROBE, probeDealt } from './balanceProbe.ts';
import { meterCrush, meterDealt } from './damageMeter.ts';
import { LIFE_PER_HP } from './bestiary.ts';
import { heroBlowLands } from './blowSounds.ts';
import { dmShare } from './classes/kit.ts';
import { blowElements, blowPhysical, coldLengthOn, critShare, damageEnemy, dealAs, isImmune, physicalPart, physicalPool, physicalShare, setLeftBlow, shove, undyingLife, weaponSkill } from './combat.ts';
import { MAX_RADIUS } from './config.ts';
import { aiCurseLength, chillLength, freezeLength, type Difficulty } from './difficulty.ts';
import { knockEnemy } from './enemies.ts';
import { hitOverlay } from './cosmetics.ts';
import { flash, onShotHit, schedule, shoot, spawnMissile, type ShotOptions } from './effects.ts';
import { monsterLevel } from './experience.ts';
import { rollProcs } from './gearHooks.ts';
import { gainMana, manaFuel } from './overdrive.ts';
import { actingMod, areaRadius } from './skillMods.ts';
import { LIFE_SCALE } from './life.ts';
import { neverCrits } from './weaponRecipe.ts';
import { thiefTick } from './thief.ts';
import { ELEMENTS, type Element, type Enemy, type Player, type Projectile, type World } from './types.ts';

export interface StrikeStats {
  /**
   * Chance (0–1) a hit doubles its physical damage: Critical Strike and what this game makes of Dexterity and Attack
   * Rating (critical).
   */
  crit: number;
  /**
   * Gear's Deadly Strike (0–1), rolled when the crit wasn't, as D2 rolls it after Critical Strike (HOR-732): together
   * 1 − (1 − crit)(1 − deadly) of hits double their physical damage (critChance).
   */
  deadly: number;
  /** Chance (0–1) a fire()d projectile flies on after a hit that would have stopped it. */
  pierce: number;
  // Gear's D2 properties (HOR-164), on physical hits.
  /** Crushing Blow's chance (0–1): a quarter of the monster's life gone, an eighth of a boss's; half that from a missile. */
  crushingBlow: number;
  /** Open Wounds' chance (0–1): the monster bleeds for 8 seconds. */
  openWounds: number;
  /** Life Stolen Per Hit, as a share of the damage (cut by the monster's Drain and the difficulty: stolen()). */
  lifeLeech: number;
  /** +% Damage to Undead and to Demons, as shares. */
  undead: number;
  demon: number;
  // HOR-171's, on physical hits too but for the crits.
  /** Hit Blinds Target and Freezes Target, in their points. */
  blind: number;
  freeze: number;
  /** Slows Target by, as a share. */
  slow: number;
  /** Hit Causes Monster to Flee's chance (0–1). */
  flee: number;
  /** Knockback, Ignore Target's Defense and Prevent Monster Heal, counted by the items that give them. */
  knockback: number;
  ignoreDefense: number;
  preventHeal: number;
  /** -% Target Defense, as a share. */
  targetDefense: number;
  /** -N to Monster Defense per Hit, in D2 Defense: each blow takes it off the monster's for good (Enemy.defenseLost). */
  defensePerHit: number;
  /** Attack Rating against Undead and Demons, as more critical strike chance against them. */
  undeadCrit: number;
  demonCrit: number;
  /** Fires Magic Arrows and Fires Explosive Arrows: the level of the skill her bow shots carry (classes/amazon.ts). */
  magicArrows: number;
  explosiveArrows: number;
}

const CRIT_MULTIPLIER = 2;
const D2_FPS = 25;
// Strafe and Multiple Shot can crit dozens of times a second; past this many flashes on screen, crits stay silent.
const MAX_CUES = 120;
const CUE_TIME = 0.28;

const stats = new WeakMap<Player, StrikeStats>();

/** The hero's strike stats, raised by passives; each run's new Player starts from none. */
export function strikeStats(player: Player): StrikeStats {
  let s = stats.get(player);
  if (!s) {
    s = {
      ...{ crit: 0, deadly: 0, pierce: 0, crushingBlow: 0, openWounds: 0, lifeLeech: 0, undead: 0, demon: 0 },
      ...{ blind: 0, freeze: 0, slow: 0, flee: 0, knockback: 0, ignoreDefense: 0, preventHeal: 0, targetDefense: 0, defensePerHit: 0 },
      ...{ undeadCrit: 0, demonCrit: 0, magicArrows: 0, explosiveArrows: 0 },
    };
    stats.set(player, s);
  }
  return s;
}

/** Adds `more` (sign 1) to the strike stats `s`, or takes it off (sign -1). */
export function addStrikes(s: StrikeStats, more: Partial<StrikeStats>, sign: 1 | -1 = 1) {
  for (const [key, value] of Object.entries(more) as [keyof StrikeStats, number][]) s[key] += sign * value;
}

// A left-hand blow under way: one inside it (a proc's, a kill's) strikes with the left hand's stats already.
let leftHanded = false;

/**
 * `strike` as a blow of a dual wielder's left hand (Player.leftHand, HOR-4644): with its weapon's damage-related stats in
 * the right hand's place for the while, as D2 1.14d counts each weapon's only for its own hand's blows. Its strike
 * stats, element shares, poison, Rest in Peace and procs on striking, on attack and on a kill; its damage is the
 * caller's, `damage × combat.ts leftHand`. Just `strike` with one weapon or none.
 */
export function asLeftHand<T>(world: Pick<World, 'player'>, strike: () => T): T {
  const p = world.player;
  const hand = p.leftHand;
  if (!hand || leftHanded) return strike();
  const s = strikeStats(p);
  const was = { weaponElements: p.weaponElements, weaponPhysical: p.weaponPhysical, gearPoison: p.gearPoison, restInPeace: p.restInPeace, gearSkills: p.gearSkills };
  addStrikes(s, hand.strikes);
  put(p, 'weaponElements', hand.weaponElements);
  put(p, 'weaponPhysical', hand.weaponPhysical);
  put(p, 'gearPoison', hand.gearPoison);
  p.restInPeace = (p.restInPeace ?? 0) + hand.restInPeace;
  p.gearSkills = leftProcs(p.gearSkills, hand.procs);
  leftHanded = true;
  setLeftBlow(true);
  try {
    return strike();
  } finally {
    leftHanded = false;
    setLeftBlow(false);
    addStrikes(s, hand.strikes, -1);
    put(p, 'weaponElements', was.weaponElements);
    put(p, 'weaponPhysical', was.weaponPhysical);
    put(p, 'gearPoison', was.gearPoison);
    put(p, 'restInPeace', was.restInPeace);
    put(p, 'gearSkills', was.gearSkills);
  }
}

/** Sets `key` on the hero, or deletes it for undefined, so a left-hand blow leaves him as it found him. */
function put<K extends keyof Player>(p: Player, key: K, value: Player[K]) {
  if (value === undefined) delete p[key];
  else p[key] = value;
}

// The left hand's procs on each set of the hero's gear skills (gearSkills.ts reads each set once): one a set.
const leftSets = new WeakMap<object, { procs: object; held: Player['gearSkills'] }>();
const NO_SKILLS = {};

/** The hero's gear skills with the left hand's procs in the right's place. */
function leftProcs(held: Player['gearSkills'], procs: Partial<Record<string, number>>): Player['gearSkills'] {
  if (!Object.keys(procs).length) return held;
  const known = leftSets.get(held ?? NO_SKILLS);
  if (known?.procs === procs) return known.held;
  const left: Partial<Record<string, number>> = { ...held };
  for (const [stat, more] of Object.entries(procs)) {
    left[stat] = (left[stat] ?? 0) + more!;
    if (!left[stat]) delete left[stat];
  }
  leftSets.set(held ?? NO_SKILLS, { procs, held: left });
  return left;
}

/**
 * The chance a hit is a critical strike, `bonus` the crit chance it adds against this monster (Attack Rating against
 * Undead and Demons): the crit's, and Deadly Strike's when that wasn't, 1 − (1 − crit)(1 − deadly) as D2 rolls them in
 * turn (D2MOO SUnitDmg.cpp: Critical Strike, then Deadly Strike).
 */
export function critChance(s: StrikeStats, bonus = 0) {
  const crit = Math.min(1, Math.max(0, s.crit + bonus));
  return crit + (1 - crit) * Math.min(1, Math.max(0, s.deadly));
}

/**
 * Damages one monster, rolling the hero's critical strike (its physical part doubled, with a gold flash on the monster;
 * gear's Attack Rating against Undead and Demons raises its chance against them), and on a weapon blow gear's Crushing Blow,
 * Open Wounds, Life Stolen, +% Damage to Undead and Demons, Ignore Target's Defense (defenseBonus), Prevent Monster
 * Heal, what the blow does to the monster (hitEffects) and the procs on striking (gearSkills.ts). `missile`: a fire()d
 * projectile's blow (an arrow, a thrown axe), which D2's Crushing Blow takes half as much with.
 *
 * A weapon blow is a physical hit, or with `blow` the blow itself of a weapon skill of another element (combat.ts
 * weaponSkill): Fire Arrow's arrow, Lightning Bolt's javelin, Power Strike's thrust, Berserk's swing. D2's attack skills
 * carry the weapon's damage (skills.txt SrcDam) with the element added, and land as a weapon's blow: their missiles fire
 * D2's domissiledamage event, which Crushing Blow, Open Wounds, the hit effects and "on striking" hang on, and take the
 * hero's Life and Mana Stolen. They rolled none of it here (HOR-4074). What spreads from the blow (Exploding Arrow's
 * blast, Lightning Fury's forks, Lightning Strike's chain) is no blow: it strikes without `blow`.
 */
export function strike(world: World, e: Enemy, amount: number, chill = 0, missile = false, blow = false) {
  if (e.dead || e.rank === 'breakable') return;
  // A summon's blow under her gear's Heart of Wolverine (World.summonPhysical, minions.ts wolverineBlow, HOR-6161): its
  // Enhanced Damage goes on the physical blow here, before Crushing Blow's share, which D2's Enhanced Damage doesn't
  // raise, and nothing the blow sets off takes it again (the Shadow Warrior's crush took the +48% too).
  const lift = world.summonPhysical;
  if (!lift) return landStrike(world, e, amount, chill, missile, blow);
  world.summonPhysical = undefined;
  try {
    landStrike(world, e, (world.element ?? 'physical') === 'physical' ? amount * (1 + lift) : amount, chill, missile, blow);
  } finally {
    world.summonPhysical = lift;
  }
}

/** strike's blow, Heart of Wolverine's share on it already. */
function landStrike(world: World, e: Enemy, amount: number, chill: number, missile: boolean, blow: boolean) {
  const s = strikeStats(world.player);
  let damage = critical(world, e, heroCrit(s, e), amount, blow);
  const physical = world.element === 'physical';
  const weapon = physical || (blow && weaponSkill(world));
  if (weapon) {
    // +% Damage to Undead and Demons adds to the blow's pool, as D2's (HOR-748), not on top of it: to its physical part
    // alone (physicalPart), as D2 adds it to dwPhysDamage, so to Fire Arrow's bow shot and not its fire.
    const pool = Math.max(1, physicalPool(world.player));
    const part = physicalPart(world);
    damage *= ((pool + part * ((e.type.undead ? s.undead : 0) + (e.type.demon ? s.demon : 0))) / pool) * defenseBonus(world, e, s);
    // D2 leeches off what the blow takes, after the monster's physical resistance and no more than the life it has
    // left (D2MOO SUnitDmg.cpp SUNITDMG_ExecuteEvents caps dwPhysDamage, resisted, at its hit points first): overkill
    // steals nothing (HOR-234), nor does a blow a physical immune shrugs off, nor Crushing Blow's share, which is D2's
    // own event after the damage (HOR-732). Only the blow's physical part: the elements gear adds to a weapon blow
    // leech nothing (physicalShare, HOR-1013), nor an elemental skill's own (Fire Arrow's fire: its bow shot steals).
    const taken = damage * physicalShare(world, e) * e.resist * (e.damageTaken ?? 1) * (e.doom ?? 1);
    if (s.lifeLeech > 0) leech(world.player, Math.min(taken, e.life) * s.lifeLeech * stolen(world, e));
    // Mana Stolen Per Hit, into ?mana's pool (HOR-570) or Energy Shield's (HOR-4932): D2's share of what the blow takes,
    // in D2's own life, cut as Life Stolen is.
    const manaLeech = manaFuel(world)?.leech ?? 0;
    if (manaLeech > 0) gainMana(world, ((Math.min(taken, e.life) / LIFE_PER_HP) * manaLeech * stolen(world, e)) / 100, 'leech');
    const crush = crushingBlow(world, e, s, missile);
    damage += crush;
    // The meter counts the crush on its own line, not the skill's (damageMeter.ts meterCrush, HOR-3152).
    if (crush > 0) meterCrush(crush / damage);
    wounds(world, e, s);
  }
  // The weapon blow under way sounds its impact (HOR-768).
  if (physical && !missile) heroBlowLands(world, e);
  damageEnemy(world, e, damage, chill);
  meterCrush(0);
  if (!weapon) return;
  if (!e.dead) hitEffects(world, e, s, missile);
  rollProcs(world, 'hit', e);
}

/**
 * Gear's events on a weapon blow that lands without strike(), one of the elements alone dealt through damageEnemy so it
 * never crits. Its Crushing Blow, Open Wounds, gear's poison, Prevent Monster Heal, hit effects and procs on striking,
 * as D2's melee attack skills fire its domeleedamage event whatever element they add (HOR-4074). No Life Stolen: D2
 * steals off the blow's physical part. Vengeance's blow took it until its weapon's blow went through strike() (HOR-5087).
 */
export function blowEvents(world: World, e: Enemy) {
  if (e.rank === 'breakable') return;
  const s = strikeStats(world.player);
  if (!e.dead) {
    // Its crush is the blow's own physical event, on the meter's own line.
    const crush = crushingBlow(world, e, s, false);
    wounds(world, e, s);
    if (crush > 0) {
      meterCrush(1);
      dealAs(world, 'physical', () => damageEnemy(world, e, crush));
      meterCrush(0);
    }
    if (!e.dead) hitEffects(world, e, s);
  }
  rollProcs(world, 'hit', e);
}

/**
 * D2's Crushing Blow on a weapon blow, when it rolls: a share of the life the monster has left, less of a boss's, and
 * less from a missile, its divisor growing with the life /players gave the monster (crushPlayers, HOR-1006).
 */
function crushingBlow(world: World, e: Enemy, s: StrikeStats, missile: boolean) {
  if (s.crushingBlow <= 0 || simRandom() >= s.crushingBlow) return 0;
  return e.life / ((crushesAsBoss(e) ? CRUSH_BOSS : CRUSH) * crushPlayers(world, e) * (missile ? CRUSH_MISSILE : 1));
}

/**
 * What a weapon blow leaves on the monster: Open Wounds' bleed, gear's poison and Venom's a gear proc or charge cast
 * (HOR-4025: the stronger stays, afflictions.ts poison), Prevent Monster Heal.
 */
function wounds(world: World, e: Enemy, s: StrikeStats) {
  if (s.openWounds > 0 && simRandom() < s.openWounds) openWounds(world, e);
  if (world.player.gearPoison) gearPoison(world, e, world.player.gearPoison);
  if (world.player.venomPoison) gearPoison(world, e, world.player.venomPoison);
  if (s.preventHeal > 0) e.noHeal = true;
}

/**
 * `amount` with its physical part doubled on a critical strike (critChance, its gold glint on the monster). D2 1.14d
 * rolls a weapon mastery's crit, then Critical Strike, then Deadly Strike, and any of them doubles the attack's physical
 * damage alone, before its fire, cold, lightning and magic are added (HOR-4161). Here those come in the hit's `amount`,
 * so only its physical part (critPart) doubles, and a hit with none can't crit: Flame Edge's fire, a Lightsabre's
 * lightning, an Ice Blast. Crits doubled the whole hit before. `blow`: a weapon skill's own blow (strike's).
 */
function critical(world: World, e: Enemy, chance: number, amount: number, blow = false) {
  const part = critPart(world, blow);
  if (part <= 0 || simRandom() >= chance) return amount;
  critCue(world, e);
  // Its extra is physical damage on a blow carrying gear's elements (combat.ts critShare, HOR-5391).
  return amount * (1 + part * (CRIT_MULTIPLIER - 1) * critShare(world, e));
}

/** The hero's chance to crit `e`: critChance with gear's Attack Rating against Undead and Demons. */
const heroCrit = (s: StrikeStats, e: Enemy) => critChance(s, (e.type.undead ? s.undeadCrit : 0) + (e.type.demon ? s.demonCrit : 0));

/**
 * The physical part of the hit being dealt now, before resistances, which is what a crit doubles (critical): a physical
 * hit's, less the elements gear adds to a weapon blow (Player.weaponElements, as combat.ts hitShare counts them) but
 * never less than the blow they came on top of (Player.weaponPhysical, HOR-4502: their shares are of the whole hit,
 * which they raise only through Attack Damage's square root, so a high-crit hero lost damage to a flat-element charm),
 * and less what a skill modifier turns to another element (Flame Edge's half fire, skillMods.ts convert). Of a hit of
 * another element, its physical share where it notes one (combat.ts physicalPart: Fire Arrow's bow shot); else, as a
 * weapon skill's own `blow` (Magic Arrow's arrow, Power Strike's thrust, Berserk's swing), all of it: D2's attack skills
 * carry the weapon's physical damage, which crits, and Berserk turns it to magic after the crit, and here the blow's
 * damage is the weapon's (combat.ts attackPower) with no part apart. What spreads from it, and a spell, has none.
 */
export function critPart(world: Pick<World, 'element' | 'source' | 'player'>, blow = false) {
  // D2's recipe: a skill D2 deals apart from the offensive pass never crits (weaponRecipe.ts NO_CRIT, HOR-6337).
  if (neverCrits(world.player, world.source)) return 0;
  if (world.element !== 'physical') return physicalPart(world) || (blow && weaponSkill(world) ? 1 : 0);
  let part = 1;
  const added = weaponSkill(world) ? blowElements(world) : undefined;
  for (const other in added) part -= added[other as Element]!;
  if (added) part = Math.max(part, blowPhysical(world) ?? 0);
  return Math.max(0, part) * (1 - (actingMod(world)?.convert?.share ?? 0));
}

/**
 * A summon's chance to crit: the Amazon's Critical Strike at her level of it, learned or from gear, as its card says
 * (classes/amazon.ts CRIT_CHANCE, the same 5 to 80%). Made as it's asked: kit.ts's imports come back round to this
 * module, so a call at load could run before dmShare is.
 */
export const summonCrit = (player: Pick<Player, 'passiveLevels'>) => dmShare(5, 80)(player.passiveLevels?.criticalStrike ?? 0);

/**
 * A summon's blow that can be a critical strike, as the Amazon's Critical Strike gives the Valkyrie's (its card): that
 * crit alone (summonCrit), on its physical part, and none of the hero's gear. D2's summon is a unit of her own
 * (SUnitDmg.cpp's events run on the attacker), so her blows roll none of her owner's Deadly Strike, Attack Rating,
 * Crushing Blow, Open Wounds, Life Stolen, hit effects or procs (HOR-1035). They rolled the hero's whole crit chance,
 * her gear's Deadly Strike and Attack Rating with it, before HOR-4161.
 */
export function summonStrike(world: World, e: Enemy, amount: number) {
  if (e.dead || e.rank === 'breakable') return;
  damageEnemy(world, e, critical(world, e, summonCrit(world.player), amount));
}

/**
 * A spell's hit that rolls none of gear's blow events (Crushing Blow, Open Wounds, Life Stolen, hit effects, procs), as
 * D2's skill missiles with HitFlags 2 (fireball, moltenboulder) skip them: the Druid's fire spells' physical part
 * (HOR-2842). Nor does it crit: D2 1.14d rolls Critical Strike and Deadly Strike on an attack's damage, and a spell's
 * missile doubles its physical damage only when an attack fires it, the crit rolled as it flies (HOR-4161). It crit at
 * the hero's chance before.
 */
export function spellStrike(world: World, e: Enemy, amount: number) {
  if (e.dead || e.rank === 'breakable' || amount <= 0) return;
  damageEnemy(world, e, amount);
}

/**
 * D2's chance to hit, 2·AR/(AR+Defense)·alvl/(alvl+dlvl) and at most 95%, lands about three blows in four for a hero
 * at par with what he fights (a Defense a third of his Attack Rating, at his level). Every blow here lands, so the blows
 * Ignore Target's Defense (no Defense: the 95%) or -% Target Defense would have landed besides come as more damage.
 * D2's Ignore Target's Defense works on every monster but a unique, a super unique and a boss: normal monsters,
 * minions and champions (DAMAGE_ApplyIgnoreAndFractionalAC); -% Target Defense works at half on super uniques and act
 * bosses, in full on random uniques. Both skipped champions and halved on every unique before (HOR-2857).
 */
const LANDS = 0.75;
const MAX_LANDS = 0.95;
export function defenseBonus(world: World, e: Enemy, s: StrikeStats) {
  // An item's Cloak of Shadows' cut on its Defense (Enemy.defenseCut, HOR-5884), before -% Target Defense's share of the rest.
  const cut = e.defenseCut && world.time < e.defenseCut.until ? e.defenseCut.by : 0;
  if (s.ignoreDefense <= 0 && s.targetDefense <= 0 && s.defensePerHit <= 0 && !e.defenseLost && !cut) return 1;
  const ignore = s.ignoreDefense > 0 && (e.rank === 'normal' || e.rank === 'champion');
  const superUnique = e.rank === 'actBoss' || (e.rank === 'boss' && !e.randomUnique);
  const lowered = Math.min(1, superUnique ? s.targetDefense / 2 : s.targetDefense);
  // -N to Monster Defense per Hit takes its Defense off for good, before -% Target Defense's share of the rest (D2MOO
  // SUnitDmg.cpp subtracts it from the defender's armorclass stat as the blow lands). This blow already strikes the
  // lowered Defense.
  const full = monsterDefense(world, e);
  if (s.defensePerHit > 0) e.defenseLost = Math.min(full, (e.defenseLost ?? 0) + s.defensePerHit);
  const left = full > 0 ? 1 - (e.defenseLost ?? 0) / full : 1;
  const defense = ignore ? 0 : ((1 - LANDS) / LANDS) * left * (1 - cut) * (1 - lowered);
  return Math.min(MAX_LANDS, 1 / (1 + defense)) / LANDS;
}

/**
 * A monster's D2 Defense, for what -N to Monster Defense per Hit takes off it: monlvl.txt's L-AC on Normal, 6 a level
 * (1 at 0), at its level in the run's terms (experience.ts monsterLevel), times monstats.txt's AC, a percent of it.
 * Monsters' own AC isn't extracted, so it's 84%, the commonest (the median of 1.14d's killable rows): a Zombie's 5 at
 * level 1, 126 at 25.
 */
const MONSTER_AC = 0.84;
export function monsterDefense(world: World, e: Enemy) {
  const level = Math.max(0, Math.round(monsterLevel(world, e)));
  return Math.round((level > 0 ? 6 * level : 1) * MONSTER_AC);
}

/**
 * D2's chance for Freezes Target and Hit Blinds Target to take on a melee blow: 30 + 5·(4·bonus + alvl − dlvl)
 * percent. Here at par (alvl = dlvl), as the hero's level runs far ahead of the monsters' as no D2 hero's does.
 */
const takes = (bonus: number) => Math.min(100, 30 + 20 * bonus);
// Dim Vision (skills.txt): 175 frames at level 1, 50 more a level, which Hit Blinds Target casts at up to level 20.
const DIM_VISION = 175;
const DIM_VISION_LEVEL = 50;
// Slows Target holds 30 seconds, renewed by each blow.
const SLOW_TIME = 30;
// Hit Causes Monster to Flee: as long as Howl's retreat at level 1 (skills.txt, 75 frames).
const FLEE_TIME = 75 / D2_FPS;
// Knockback shoves a monster 3 subtiles back along D2's floor (HOR-4876): D2 1.14d scales the push so its longer floor
// axis is 3 whole subtiles, so it runs 96 px across the screen, 48 down it and 54 along an axis. A floor subtile is 16 px
// across and 8 down along either axis (actPortal.ts floorDistance). Whether it moves is its type's chance (bestiary.ts
// knockChance); never an act boss, nor a frozen monster.
const KNOCK_SUBTILES = 3;
// A missile's Knockback fades on a monster knocked again and again (HOR-6226, the owner's call): each knock it took from
// one in the last moments halves the next one's push, the count fading by one a second, so a stream of arrows no longer
// shoves the pack out of reach. A melee blow's push stays whole.
const KNOCK_FADE = 1;

/** How far Knockback shoves `e` away from `from`, in world units: 3 subtiles along the floor's longer axis between them. */
export function knockDistance(from: { x: number; y: number }, e: { x: number; y: number }) {
  const x = e.x - from.x;
  const y = e.y - from.y;
  // Subtiles along the floor's axes: one runs right and down the screen, the other left and down.
  const a = (x / 16 + y / 8) / 2;
  const b = (y / 8 - x / 16) / 2;
  const longer = Math.max(Math.abs(a), Math.abs(b));
  if (!longer) return 0;
  const da = Math.trunc((a / longer) * KNOCK_SUBTILES);
  const db = Math.trunc((b / longer) * KNOCK_SUBTILES);
  return SimMath.hypot((da - db) * 16, (da + db) * 8);
}

/**
 * What gear makes a physical blow do to the monster it hits, D2's way. Only a normal monster or a minion is frozen,
 * blinded or put to flight: Freezes Target only chills a champion, a unique or an act boss.
 */
function hitEffects(world: World, e: Enemy, s: StrikeStats, missile = false) {
  const { player } = world;
  const normal = e.rank === 'normal';
  const { difficulty } = world;
  if (s.freeze > 0) {
    // D2's freeze length: 25 frames and two more for each point the roll fell under the chance (1 to 9 seconds), over
    // the difficulty's MonsterFreezeDivisor, or as a chill its MonsterColdDivisor (HOR-448), after its cold resistance's
    // share (combat.ts coldLengthOn, HOR-1059).
    const chance = takes(s.freeze);
    const roll = Math.floor(simRandom() * 100);
    const time = roll < chance ? (2 * (chance - roll) + 25) / D2_FPS : 0;
    if (time > 0 && normal) freeze(world, e, freezeLength(difficulty, time) * coldLengthOn(world, e));
    else if (time > 0 && !isImmune(world, e, 'cold')) e.chilledFor = Math.max(e.chilledFor, chillLength(difficulty, time) * coldLengthOn(world, e));
  }
  if (s.blind > 0 && normal) {
    // Dim Vision at level 1, and one more for every 5 points the roll fell under the chance, over the difficulty's
    // AiCurseDivisor (HOR-448).
    const chance = takes(s.blind);
    const roll = Math.floor(simRandom() * 100);
    const level = Math.min(20, Math.floor((chance - roll) / 5) + 1);
    if (roll < chance) blind(world, e, aiCurseLength(difficulty, (DIM_VISION + DIM_VISION_LEVEL * (level - 1)) / D2_FPS));
  }
  if (s.slow > 0) slow(world, e, s.slow, SLOW_TIME);
  if (s.flee > 0 && normal && simRandom() < s.flee) scare(world, e, player, FLEE_TIME);
  if (s.knockback > 0 && e.rank !== 'actBoss' && !isFrozen(world, e) && simRandom() < e.type.knockback) {
    shove(world, e, player, knockDistance(player, e) * (missile ? missileKnock(world, e) : 1));
    if (knockEnemy(e)) hitOverlay(world, e, e.lastHit);
  }
}

/** The share of a missile's Knockback push left on `e` (KNOCK_FADE), counting this knock towards the next. */
export function missileKnock(world: World, e: Enemy) {
  const knocks = Math.max(0, (e.missileKnocks ?? 0) - (world.time - (e.missileKnockedAt ?? world.time)) / KNOCK_FADE);
  e.missileKnocks = knocks + 1;
  e.missileKnockedAt = world.time;
  return SimMath.pow(0.5, knocks);
}

// D2's Crushing Blow (D2Game's SKILLITEM_EventFunc16_CrushingBlow, D2MOO SkillItem.cpp): the monster's current life
// over 4, over 8 for a boss (monstats boss, or a super unique; not a random unique, HOR-732), and that divisor doubled when a missile deals the blow
// (its DOMISSILEDMG event: arrows, bolts, thrown weapons), so an eighth and a sixteenth. Nightmare and Hell don't change
// it. /players does: D2 adds the life bonus the player count gives the monster (+50% a player past the first) to the
// divisor, so a blow takes the same share of a monster's own life at any count (crushPlayers, HOR-1006). A Terror tier's
// /players past 8 (difficulty.ts tierPlayersTop) goes on the same way: without it a blow took a quarter of a tier-170
// monster's life, 89 times D2's share, and Crushing Blow alone carried a hero up the tiers (HOR-3360).
const CRUSH = 4;
const CRUSH_BOSS = 8;
const CRUSH_MISSILE = 2;
// Life Stolen heals by a share of the damage dealt; monsters here have LIFE_PER_HP (4) times D2's life and the hero
// LIFE_SCALE (2) times, so half of it keeps D2's share of the hero's life a hit.
const LEECH_SCALE = LIFE_SCALE / LIFE_PER_HP;
// DifficultyLevels.txt LifeStealDivisor (ManaStealDivisor is the same): D2 divides a hero's leech by it on each difficulty.
const STEAL_DIVISOR: Record<Difficulty, number> = { normal: 1, nightmare: 2, hell: 3 };

/**
 * The share of Life Stolen that works on `e`, D2 1.10+'s way (D2Game's SUNITDMG_ExecuteEvents, D2MOO SUnitDmg.cpp): the
 * monster's monstats Drain for the difficulty in percent (MonsterType.drain: 100 for a zombie on Normal, 75 on
 * Nightmare, 50 on Hell; 0 for a skeleton), over the difficulty's LifeStealDivisor. A Hell zombie gives up a sixth.
 * D2 cuts Mana Stolen the same way: here it is Faster Cast Rate (items.ts gearTotals), and with ?mana mana too (HOR-570).
 */
function stolen(world: World, e: Enemy) {
  return e.type.drain / 100 / STEAL_DIVISOR[world.difficulty];
}

// Open Wounds: D2's bleed lasts 8 seconds, ticking here twice a second.
const BLEED_TIME = 8;
const BLEED_TICK = 0.5;

/**
 * Crushing Blow's divisor for `/players` (HOR-1006): the life bonus the monster spawned with (Enemy.toughness, enemies.ts
 * lifeScale: 4.5 at /players 8). Not an act boss's off a Terror tier: his toughness is his own toughening, not /players.
 */
const crushPlayers = (world: World, e: Enemy) => (e.rank === 'actBoss' && !world.terror ? 1 : Math.max(1, e.toughness ?? 1));
/** Whom Crushing Blow takes an eighth of: an act boss (monstats boss) or a super unique (MONTYPEFLAG_SUPERUNIQUE). */
const crushesAsBoss = (e: Enemy) => e.rank === 'actBoss' || (e.rank === 'boss' && !e.randomUnique);

function leech(player: Player, life: number) {
  player.life = Math.min(player.maxLife, player.life + life * LEECH_SCALE);
}

/**
 * Open Wounds' bleed, D2's damage a second for the hero's level in this game's monster life, half on a champion or a
 * unique (D2's monster type flags 0xC, SkillItem.cpp SKILLITEM_EventFunc15_OpenWounds), in full on an act boss, whom
 * D2 spawns as a plain monster (HOR-732). A new one on a bleeding monster starts its 8 seconds again rather than
 * stacking, as D2's does.
 *
 * D2's bleed is a state of negative life regeneration (STAT_HPREGEN), no damage event: no resistance, immunity or
 * lowered guard cuts it, so a physical immune bleeds in full (HOR-1009). Its ticks are of no element and no skill
 * (`BLEED`), and take the life off directly, as a poison tick does (afflictions.ts): no flash, no hit sound, no Lightning
 * Enchanted bolts. Only the killing tick goes through damageEnemy, so the kill counts as any other.
 */
function openWounds(world: World, e: Enemy) {
  const bleeding = bleeds.get(e);
  bleeds.set(e, world.time + BLEED_TIME);
  if (bleeding !== undefined && bleeding > world.time) return;
  const dps = (bleedPerFrame(world.player.level) * D2_FPS * LIFE_PER_HP) / 256 / (e.rank === 'champion' || e.rank === 'boss' ? 2 : 1);
  const tick = () => {
    if (e.dead || world.time > (bleeds.get(e) ?? 0)) return;
    // The treasure thief's a second at most of THIEF_HIT_CAP (HOR-2552).
    const bled = dps * BLEED_TICK * (e.doom ?? 1);
    const taken = e.thief ? thiefTick(e, bled, BLEED_TICK) : bled;
    // An unkillable dummy (HOR-8670) takes the whole tick, its life filled again past its last.
    if (e.life - taken <= 0 && !e.undying) damageEnemy(world, e, e.life / (e.resist * (e.damageTaken ?? 1) * (e.doom ?? 1)));
    else {
      meterDealt(world, e, taken);
      if (PROBE) probeDealt(world, e, taken);
      e.life -= taken;
      if (e.undying && e.life <= 0) e.life = undyingLife(e.life, e.maxLife);
    }
    schedule(world, BLEED_TICK, tick);
  };
  const { element, source } = world;
  world.element = null;
  world.source = BLEED;
  schedule(world, BLEED_TICK, tick);
  world.element = element;
  world.source = source;
}

/** What Open Wounds' ticks are dealt as (World.source): no skill's, so no weapon blow's split either. */
const BLEED = 'open wounds';

const bleeds = new WeakMap<Enemy, number>();

/**
 * D2 1.10's Open Wounds damage a frame, in 256ths of a point, for a hero of level `clvl`: 40, and 9 a level to 15, 18 to
 * 30, 27 to 45, 36 to 60 and 45 past it (SKILLITEM_CalculateOpenWoundsHpRegen).
 */
function bleedPerFrame(clvl: number) {
  if (clvl < 16) return 9 * clvl + 31;
  if (clvl < 31) return 18 * clvl - 104;
  if (clvl < 46) return 27 * clvl - 374;
  if (clvl < 61) return 36 * clvl - 779;
  return 45 * clvl - 1319;
}

/** What gear's poison ticks are dealt as (World.source): the gear's, on its own line, as Open Wounds' bleed is. */
const GEAR_POISON = 'poison (gear)';

/**
 * Gear's poison on the monster a weapon blow hits (HOR-3566): its dose over its length, in this game's monster life
 * (LIFE_PER_HP times D2's points, as Attacker Takes Damage and Open Wounds are), resisted as poison. As D2's
 * (SUnitDmg.cpp DAMAGE_ApplyPoison), it doesn't stack: a blow on a poisoned monster starts it again, and the stronger
 * poison stays (afflictions.ts poison). So a charm's poison deals its dose a length on a monster at most, however many
 * blows land; as the blow's flat damage it raised every blow's Attack Damage, a Strafe's hundreds a second.
 */
function gearPoison(world: World, e: Enemy, { dose, seconds }: { dose: number; seconds: number }) {
  const source = world.source;
  world.source = GEAR_POISON;
  poison(world, e, (dose * LIFE_PER_HP) / seconds, seconds);
  world.source = source;
}

/** Gear's Attacker Takes Damage (and Lightning Damage): what a monster that strikes the hero in melee takes back. */
export function thornsBack(world: World, attacker: Enemy) {
  const thorns = world.player.thorns;
  if (!thorns || attacker.dead) return;
  const was = world.element;
  const source = world.source;
  world.source = 'thorns (gear)';
  for (const element of ELEMENTS) {
    const points = thorns[element] ?? 0;
    if (points <= 0 || attacker.dead) continue;
    // D2's points against this game's monster life (LIFE_PER_HP times D2's), each of its element for immunities.
    world.element = element;
    damageEnemy(world, attacker, points * LIFE_PER_HP);
  }
  world.element = was;
  world.source = source;
}

/** strike() on every monster whose body overlaps the circle; returns who was in it. */
export function strikeArea(world: World, x: number, y: number, radius: number, amount: number, chill = 0) {
  radius *= areaRadius(actingMod(world));
  const caught: Enemy[] = [];
  world.grid.query(x, y, radius + MAX_RADIUS, (e) => {
    const r = radius + e.radius;
    if (!e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 <= r * r) caught.push(e);
  });
  for (const e of caught) strike(world, e, amount, chill);
  return caught;
}

export interface FireOptions extends Omit<ShotOptions, 'onExpire'> {
  /** Hit sound key; defaults to `${sound ?? kind}.hit` like shoot()'s. */
  hitSound?: string;
  /** Runs on each monster it hits, after the damage: explode, split, set the ground on fire. */
  onHit?: (world: World, p: Projectile, e: Enemy) => void;
  /** Runs when its time runs out, not when a hit uses it up. */
  onExpire?: (world: World, p: Projectile) => void;
  /** False: past its own pierce the hero's Pierce chance never carries it on, as D2's missiles without missiles.txt's Pierce (guidedarrow). */
  heroPierce?: boolean;
  /** The weapon skill's own arrow or javelin (strike's `blow`): a hit of another element is a weapon blow too. */
  blow?: boolean;
  /** Thrown from a dual wielder's left hand (HOR-4644): its hits strike with that hand's stats (asLeftHand). */
  leftHand?: boolean;
}

/** shoot(), but each hit can crit, and a hit that would stop it lets it fly on with the hero's Pierce chance. */
export function fire(world: World, kind: string, x: number, y: number, angle: number, speed: number, o: FireOptions) {
  const { damage, onFly, onHit } = o;
  const heroPierce = o.heroPierce ?? true;
  const blow = o.blow ?? false;
  const hitSound = o.hitSound ?? `${o.sound ?? kind}.hit`;
  // Its hit rides on the projectile (Projectile.strike), so a skill modifier's Split or Ricochet carries it on.
  return shoot(world, kind, x, y, angle, speed, {
    ...o,
    damage: 0,
    strike: damage,
    onFly: (w, p, dt) => {
      onFly?.(w, p, dt);
      if ((p.strike ?? 0) > 0 && !p.dead && p.life > 0) {
        const test = () => hitTest(w, p, p.strike!, hitSound, onHit, heroPierce, blow);
        if (o.leftHand) asLeftHand(w, test);
        else test();
      }
    },
  });
}

// What a hit test finds, in the grid's order: one list and one query callback for every projectile's test, where each
// test made a list and a closure, for every arrow in the air every frame (HOR-527).
const touched: Enemy[] = [];
let testing: Projectile | null = null;
function touch(e: Enemy) {
  const p = testing!;
  if (e.dead || p.hits.has(e)) return;
  const r = p.radius + e.radius;
  if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= r * r) touched.push(e);
}

/** shoot()'s hit test, with crits, the Pierce chance (unless `heroPierce` is off) and onHit. A spent projectile is let expire this frame, quietly. */
function hitTest(world: World, p: Projectile, damage: number, hitSound: string, onHit: FireOptions['onHit'], heroPierce: boolean, blow: boolean) {
  touched.length = 0;
  testing = p;
  world.grid.query(p.x, p.y, p.radius + MAX_RADIUS, touch);
  testing = null;
  // Most frames an arrow touches nothing. What it hits is copied out: the hits run onHit, which may fire more.
  if (!touched.length) return;
  const hit = touched.slice();
  let spent = false;
  for (const e of hit) {
    if (spent) break;
    p.hits.add(e);
    strike(world, e, damage, p.chill, true, blow);
    if (p.anim?.explosion) spawnMissile(world, p.anim.explosion, p.x, p.y);
    if (p.anim?.overlay) spawnMissile(world, p.anim.overlay, e.x, e.y, { follow: e });
    play(hitSound, { at: p });
    onHit?.(world, p, e);
    onShotHit(world, p, e);
    if (p.pierce > 0) p.pierce--;
    else if (!heroPierce || simRandom() >= strikeStats(world.player).pierce) spent = true;
  }
  if (spent) {
    // updateProjectiles removes it right after onFly once its life is out; it hit something, so no onExpire.
    p.onExpire = null;
    p.life = 0;
  }
}

/** A gold four-pointed glint over the monster: D2 has no crit art, so this marks a critical strike. */
function critCue(world: World, e: Enemy) {
  if (world.flashes.length > MAX_CUES) return;
  const size = 9 + e.radius * 0.6;
  flash(world, CUE_TIME, e.x, e.y - e.radius - 22, (g) => {
    g.blendMode = 'add';
    const star = (r: number, w: number) => [0, -r, w, -w, r, 0, w, w, 0, r, -w, w, -r, 0, -w, -w];
    g.poly(star(size * 1.6, size * 0.28)).fill({ color: 0xffd54a, alpha: 0.95 });
    g.poly(star(size * 0.9, size * 0.18)).fill({ color: 0xfff6d0 });
    g.circle(0, 0, size * 0.75).stroke({ width: 2, color: 0xffc23a, alpha: 0.8 });
  });
}
