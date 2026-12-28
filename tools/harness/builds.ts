/**
 * The builds the balance harness plays (HOR-193): two or three of each class's iconic Diablo II builds, as the cards
 * they want most first (picker.ts), and "smart" for each class, which wants nothing in particular and takes what a
 * player keen on damage would. A class whose smart pick doesn't play as the live boards' players do has their build too
 * ('boards', HOR-4794), which the balance check's hero plays (check.ts CHECK_BUILDS).
 *
 * Each plan names a build's core skill first, then the catalysts that evolve it towards the skill the build is named
 * for (Ice Blast → Glacial Spike → Blizzard), then its D2 synergies and helpers. Evolved skills are never offered: a plan
 * reaches them through their base skill and catalyst, as the game does.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQ_LEVELS } from '../../src/game/classes/reqLevels.ts';
import type { Plan } from './picker.ts';

export interface BuildDef extends Plan {
  /** Short id, used in run file names: 'blizzard'. */
  id: string;
  /** As D2 players call it. */
  name: string;
  /**
   * A melee build of a class that otherwise plays from range: the driver keeps it at the horde's edge, as it does a
   * Barbarian or Paladin (matrix.ts, kite.ts), and the smart pick doesn't pass its in-reach skills by (HOR-204: kiting
   * at 140, the Martial Arts Assassin's claws and kicks dealt 16-42% of her damage; Fire Blast and its Wakes the rest;
   * HOR-206: the Shapeshifter Druid's wereforms only shifted when monsters caught up with him, and dealt 10-30%).
   */
  melee?: boolean;
  /**
   * A build that fights inside the pack, as D2's players of it do (HOR-5084): with the driver's `wade` (the depth
   * test's), it stands in the horde while its life holds and backs off to recover, where the matrix's bot keeps every
   * melee build at the tip of its weapon (KEEP). The Zealot, Smiter, Frenzy and Whirlwind killed at 0.37-0.83× the
   * median build at the edge, and at the median in the arena and on the live boards. The melee weapon builds: the
   * Paladin's but the Hammerdin, the Barbarian's but Throw, and the Shapeshifter Druid. Not the Martial Arts Assassin
   * (HOR-5104): on a caster's life she died 18.2 times per 1,000 kills wading, to blows past her whole life, and 3.5
   * at the weapon's tip, at the median build's kills, as her players strike between charge-ups.
   */
  wade?: boolean;
  /**
   * A spell build of a melee class (the Hammerdin): the driver keeps it at the class's distance, at the horde's edge
   * where its hammers spiral through, but its picks pass by skills that only strike in reach as a ranged plan's do
   * (picker.ts Plan.ranged). A D2 Hammerdin puts no points in Sacrifice, Zeal or Smite; here the smart fallback took
   * them as damage skills, and Sacrifice's price was two-thirds of all the Hammerdin took in Acts I-III while it dealt
   * under 2% of his damage (HOR-207).
   */
  caster?: boolean;
  /**
   * The D2 item type its weapons are (gear.ts ofKind): with --equip the bot wears no other weapon, as a player of the
   * build keeps to it. The boards' Throw Barbarian's axes (HOR-4794).
   */
  weapon?: string;
}

const CASTER = ['energy', 'vitality'];
const FIGHTER = ['strength', 'vitality', 'dexterity'];
const SHOOTER = ['dexterity', 'vitality', 'strength'];

/**
 * How far from the horde's nearest edge the driver keeps the hero (driver.ts DriverOptions.keep, past both bodies): a
 * caster at range; a melee class or build at the tip of its weapon, inside its own reach (44 to 48: the Druid's,
 * Paladin's, Assassin's and Barbarian's REACH) and outside the monsters' (6 to start a blow, 20 for one under way to
 * land: enemies.ts REACH, REACH_SLACK), as a D2 player swings from as far off as his weapon lets him. HOR-384: at 25
 * the horde's walk closed the gap every frame and the melee classes stood in its blows and under its shooters' pots,
 * losing lives in Act II at 2-5x the ranged classes' rate. 12-minute smart kiting runs, Act II lives a minute (median of
 * 12): Barbarian 0.245 at 25, 0.115 at 40, with kills a minute 317 and 427; Paladin 0.185 and 0.08.
 */
export const KEEP = { ranged: 140, melee: 40 };

/** The classes that cast when the run has no build plan (kite.ts --pick first). */
const CASTER_CLASSES = new Set(['sorceress', 'necromancer']);

/**
 * Whether a build fights with spells: one whose attribute points go to neither Strength nor Dexterity (CASTER, a
 * Summoner's), or a melee class's spell build (the Hammerdin: BuildDef.caster). Without a plan, the Sorceress and the
 * Necromancer. With --equip (HOR-282, gear.ts) a caster leaves the attack-only stats out of her gear's worth: her
 * spells take nothing from them.
 */
export function isCaster(cls: string, plan?: { attributes: string[]; caster?: boolean } | null): boolean {
  if (!plan) return CASTER_CLASSES.has(cls);
  return !!plan.caster || !plan.attributes.some((a) => a === 'strength' || a === 'dexterity');
}

/**
 * The smart build: no plan, but for its first card (HOR-420) the class's starting skill before it, so its runs compare
 * with those before (the Paladin's Blessed Hammer and the Barbarian's Double Swing are their first card's exception,
 * classes/reqLevels.ts FIRST_CARD_EXCEPTIONS). Its points go as AUTO STATS spends them (HOR-1175: by the build it
 * holds; its `attributes` were the class's usual split, and put a smart Paladin's on Strength while Blessed Hammer, a
 * spell here, dealt his damage), and `attributes` stays for whether it's a caster (isCaster) and its gear's worth.
 */
const smart = (attributes: string[], first: string[]): BuildDef => ({ id: 'smart', name: 'Smart', prefer: [], attributes, first, autoStats: true });

export const BUILDS: Record<string, BuildDef[]> = {
  sorceress: [
    {
      // D2's Blizzard Sorceress: Ice Blast evolves into Glacial Spike (Faster Cast Rate), then Blizzard (Replenish
      // Life); Ice Bolt and Frost Nova are its synergies, Frozen Orb (Ice Bolt and Cold Mastery) its other nuke. Ice
      // Bolt comes second: it's Ice Blast's prerequisite (skills.txt reqskill1), what a cold Sorceress puts her points
      // in until Ice Blast opens at 6, and her rerolls wait for Ice Blast (HOR-207: with the passives ahead of it, two
      // of three runs spent levels 2-5 on Faster Cast Rate, Replenish Life, Warmth and Frozen Armor, and leveled no
      // damage skill until 6 or 7).
      id: 'blizzard',
      name: 'Blizzard',
      first: ['skill:iceBolt'],
      coreLevel: REQ_LEVELS.iceBlast,
      prefer: ['skill:iceBlast', 'skill:iceBolt', 'passive:fcr', 'passive:replenish', 'skill:frostNova', 'passive:coldMastery', 'skill:frozenArmor', 'passive:warmth', 'passive:energyShield'],
      attributes: CASTER,
    },
    {
      // D2's Meteor Sorceress: Fire Bolt → Fire Ball (Warmth) → Meteor (Enchant); Blaze → Fire Wall as a second fire skill.
      id: 'meteor',
      name: 'Meteor',
      first: ['skill:fireBolt'],
      prefer: ['skill:fireBolt', 'passive:warmth', 'passive:enchant', 'skill:blaze', 'passive:frw', 'skill:inferno', 'skill:hydra', 'passive:fireMastery', 'passive:energyShield'],
      attributes: CASTER,
    },
    {
      // D2's Lightning Sorceress: Charged Bolt → Chain Lightning (Energy Shield), Nova → Thunder Storm (Lightning
      // Mastery), Lightning, and Static Field for bosses. She fights Act I with Charged Bolt, every point in it but one in
      // Static Field and one in Warmth (HOR-224): her rerolls go to Charged Bolt from the start, and Static Field and
      // Warmth take one level each from the plan. Before, with Charged Bolt not on offer she leveled them ahead of all
      // else (Warmth 5 by level 10, Static Field 3 by 9), and in one run of six had no Charged Bolt until level 12.
      id: 'lightning',
      name: 'Lightning',
      first: ['skill:chargedBolt'],
      coreLevel: REQ_LEVELS.chargedBolt,
      onePoint: ['skill:staticField', 'passive:warmth'],
      prefer: ['skill:chargedBolt', 'skill:nova', 'passive:energyShield', 'passive:lightningMastery', 'skill:lightning', 'skill:staticField', 'passive:warmth', 'passive:fcr'],
      attributes: CASTER,
    },
    // A D2 Sorceress puts a point in Frozen Armor as it opens (HOR-430: offered at levels 5-13 in 10 of 12 fresh Act I
    // runs, it was never taken, as a skill that deals no damage; 7 of the 12 died in Act I, nearly all to arrows).
    { ...smart(CASTER, ['skill:fireBolt']), onePoint: ['skill:frozenArmor'] },
  ],
  necromancer: [
    {
      // D2's Summoner: skeletons and mages with Skeleton Mastery, a golem (Golem Mastery, Summon Resist), Amplify
      // Damage and Corpse Explosion to clear. Amplify Damage takes one point, as D2's curses do (their effect stands at
      // every level; more points only widen and lengthen them): with it in the plan, the plan took every level of it
      // (HOR-264: a Poison run died in Act II at level 34 with Amplify Damage at 8 and Poison Dagger still at 7).
      id: 'summon',
      name: 'Summoner',
      first: ['skill:raiseSkeleton'],
      onePoint: ['skill:amplifyDamage'],
      prefer: ['skill:raiseSkeleton', 'passive:skeletonMastery', 'skill:raiseSkeletalMage', 'skill:clayGolem', 'passive:golemMastery', 'passive:summonResist', 'skill:amplifyDamage', 'skill:corpseExplosion', 'passive:boneArmor'],
      // His points as AUTO STATS spends them: in Energy, which his summons and spells all take since HOR-2963 (his
      // skeletons and golems took Strength alone, HOR-2383). `attributes` stays for his gear (isCaster): a weapon's
      // attack-only stats do nothing for them.
      attributes: ['vitality', 'energy'],
      autoStats: true,
    },
    {
      // D2's Bone Necromancer: Teeth → Bone Spear (Bone Wall) → Bone Spirit (Bone Armor), Bone Prison, Corpse Explosion.
      id: 'bone',
      name: 'Bone',
      first: ['skill:teeth'],
      onePoint: ['skill:amplifyDamage'],
      prefer: ['skill:teeth', 'passive:boneWall', 'passive:boneArmor', 'skill:bonePrison', 'skill:corpseExplosion', 'skill:amplifyDamage', 'passive:fcr'],
      attributes: CASTER,
    },
    {
      // D2's Poison Necromancer: Poison Dagger → Poison Explosion (Faster Cast Rate) → Poison Nova (Lower Resist).
      id: 'poison',
      name: 'Poison Nova',
      first: ['skill:teeth', 'skill:raiseSkeleton'],
      onePoint: ['skill:amplifyDamage'],
      prefer: ['skill:poisonDagger', 'passive:fcr', 'passive:lowerResist', 'skill:corpseExplosion', 'skill:amplifyDamage', 'skill:teeth', 'passive:boneArmor'],
      attributes: CASTER,
    },
    smart(CASTER, ['skill:raiseSkeleton']),
  ],
  paladin: [
    {
      // D2's Hammerdin: Blessed Hammer → Zakarum's Hand (Concentration), Vigor, Holy Shield → Exile (Defiance).
      id: 'hammerdin',
      name: 'Hammerdin',
      first: ['skill:blessedHammer'],
      caster: true,
      prefer: ['skill:blessedHammer', 'passive:concentration', 'passive:vigor', 'skill:holyShield', 'passive:defiance', 'passive:meditation', 'skill:holyBolt'],
      attributes: CASTER,
    },
    {
      // D2's Zealot: Zeal → Passion (Might), Fanaticism, Blessed Aim, Charge → Herald of Zakarum (Vigor).
      id: 'zealot',
      wade: true,
      name: 'Zealot',
      first: ['skill:blessedHammer'],
      prefer: ['skill:zeal', 'passive:might', 'passive:fanaticism', 'passive:blessedAim', 'skill:charge', 'passive:vigor', 'skill:sacrifice'],
      attributes: FIGHTER,
    },
    {
      // D2's Smiter: Smite and Holy Shield (Defiance for Exile), Might, Blessed Aim, Fanaticism.
      id: 'smiter',
      wade: true,
      name: 'Smiter',
      first: ['skill:blessedHammer'],
      prefer: ['skill:smite', 'passive:might', 'skill:holyShield', 'passive:defiance', 'passive:blessedAim', 'passive:fanaticism', 'skill:zeal'],
      attributes: FIGHTER,
    },
    {
      // D2's Auradin (HOR-1138, tools/balance/ladder.ts ARCHETYPES): Zeal → Passion (Might) with the elemental auras on
      // his blows, Holy Fire, Holy Shock and Conviction, Charge → Herald of Zakarum (Vigor), Salvation.
      id: 'auradin',
      wade: true,
      name: 'Auradin',
      first: ['skill:blessedHammer'],
      prefer: ['skill:zeal', 'passive:might', 'passive:holyFire', 'passive:holyShock', 'passive:conviction', 'skill:charge', 'passive:vigor', 'passive:salvation'],
      attributes: FIGHTER,
    },
    {
      // D2's Avenger (HOR-2288, ladder.ts ARCHETYPES): Vengeance → Rusthandle (Conviction), Zeal → Passion (Might)
      // until Vengeance opens at 18, Salvation, Charge → Herald of Zakarum (Vigor). His rerolls wait for Vengeance.
      id: 'avenger',
      wade: true,
      name: 'Avenger',
      first: ['skill:blessedHammer'],
      coreLevel: REQ_LEVELS.vengeance,
      prefer: ['skill:vengeance', 'passive:conviction', 'skill:zeal', 'passive:might', 'passive:salvation', 'skill:charge', 'passive:vigor'],
      attributes: FIGHTER,
    },
    {
      // The boards' Paladin (HOR-4794, the live boards on 30 Oct: a fifth of all Paladin runs hold these ten skills):
      // Zeal → Passion (Might), Smite → Alma Negra (Fanaticism), Charge → Herald of Zakarum (Vigor) and Vengeance →
      // Rusthandle (Conviction), each base maxed again beside its evolution, Sacrifice and Holy Shield at 8, Holy Shock,
      // Concentration, Salvation, Holy Fire and the fire and lightning resists: his ten passives, so no Defiance or
      // Redemption evolves Holy Shield or Sacrifice away. The balance check's hero.
      id: 'boards',
      name: "The boards' Zealot",
      first: ['skill:blessedHammer'],
      prefer: ['skill:zeal', 'passive:might', 'skill:smite', 'passive:fanaticism', 'skill:charge', 'passive:vigor', 'skill:vengeance', 'passive:conviction', 'skill:sacrifice', 'skill:holyShield', 'passive:holyShock', 'passive:concentration', 'passive:salvation', 'passive:holyFire', 'passive:resistFire', 'passive:resistLightning'],
      again: ['skill:zeal', 'skill:smite', 'skill:charge', 'skill:vengeance'],
      attributes: FIGHTER,
    },
    smart(FIGHTER, ['skill:blessedHammer']),
  ],
  barbarian: [
    {
      // D2's Whirlwind Barbarian: Whirlwind (level 30; a respec of an early combat skill before that), Double Swing →
      // Frenzy (Increased Speed) until then, Shout → Battle Orders (Vitality), Battle Cry, Sword Mastery.
      id: 'whirlwind',
      wade: true,
      name: 'Whirlwind',
      first: ['skill:doubleSwing'],
      coreLevel: REQ_LEVELS.whirlwind,
      prefer: ['skill:whirlwind', 'skill:doubleSwing', 'passive:increasedSpeed', 'skill:shout', 'passive:vitality', 'skill:bash', 'passive:swordMastery', 'skill:battleCry', 'passive:ironSkin'],
      attributes: FIGHTER,
    },
    {
      // D2's Frenzy Barbarian: Double Swing → Frenzy (Increased Speed), Bash → Concentrate (Axe Mastery) → Berserk (Iron
      // Skin), Shout.
      id: 'frenzy',
      wade: true,
      name: 'Frenzy',
      first: ['skill:doubleSwing'],
      prefer: ['skill:doubleSwing', 'passive:increasedSpeed', 'skill:bash', 'passive:axeMastery', 'passive:ironSkin', 'skill:shout', 'passive:vitality', 'skill:battleCry'],
      attributes: FIGHTER,
    },
    {
      // D2's Throw Barbarian: Double Throw → Lacerator (Throwing Mastery), Shout, Howl, War Cry.
      id: 'throw',
      name: 'Throw',
      first: ['skill:doubleSwing'],
      prefer: ['skill:doubleThrow', 'passive:throwingMastery', 'skill:shout', 'passive:vitality', 'skill:warCry', 'skill:howl', 'passive:ironSkin'],
      attributes: FIGHTER,
    },
    {
      // The boards' Barbarian (HOR-4794: nearly every run past tier 50 maxes Double Throw and Grim Ward): Double Throw →
      // Lacerator (Throwing Mastery) and Double Swing → Frenzy (Increased Speed), both maxed again, Bash → Concentrate
      // (Axe Mastery) → Berserk (Iron Skin) with Concentrate back, Shout → Battle Orders → Battle Command (Vitality, Find
      // Item), Battle Cry, Taunt and Grim Ward at 8. The balance check's hero.
      id: 'boards',
      name: "The boards' Throw Barbarian",
      first: ['skill:doubleSwing'],
      prefer: ['skill:doubleThrow', 'passive:throwingMastery', 'skill:doubleSwing', 'passive:increasedSpeed', 'skill:taunt', 'skill:battleCry', 'skill:grimWard', 'skill:bash', 'passive:axeMastery', 'passive:ironSkin', 'skill:shout', 'passive:vitality', 'passive:findItem', 'passive:naturalResistance', 'passive:increasedStamina'],
      again: ['skill:doubleThrow', 'skill:doubleSwing', 'skill:concentrate'],
      weapon: 'axe',
      attributes: FIGHTER,
    },
    smart(FIGHTER, ['skill:doubleSwing']),
  ],
  amazon: [
    {
      // D2's Javazon: Lightning Bolt → Lightning Fury and Power Strike → Charged Strike → Lightning Strike (Inner Sight,
      // Penetrate), Poison Javelin → Plague Javelin (Avoid), the Valkyrie.
      id: 'javazon',
      name: 'Javazon',
      first: ['skill:magicArrow', 'skill:fireArrow'],
      prefer: ['skill:lightningBolt', 'skill:powerStrike', 'passive:penetrate', 'passive:innerSight', 'skill:poisonJavelin', 'passive:avoid', 'skill:valkyrie', 'passive:criticalStrike'],
      attributes: SHOOTER,
    },
    {
      // D2's Bowazon: Multiple Shot → Strafe (Critical Strike), Guided Arrow → Widowmaker (Pierce), Cold Arrow → Ice
      // Arrow (Dodge) → Freezing Arrow (Slow Missiles), the Valkyrie.
      id: 'bowazon',
      name: 'Bowazon',
      first: ['skill:magicArrow', 'skill:fireArrow'],
      prefer: ['skill:multipleShot', 'passive:criticalStrike', 'skill:guidedArrow', 'passive:pierce', 'skill:coldArrow', 'passive:dodge', 'passive:slowMissiles', 'skill:valkyrie'],
      attributes: SHOOTER,
    },
    smart(SHOOTER, ['skill:magicArrow', 'skill:fireArrow']),
  ],
  assassin: [
    {
      // D2's Trapsin: Charged Bolt Sentry → Lightning Sentry → Death Sentry (Faster Cast Rate), Fire Blast → Wake of
      // Fire → Wake of Inferno (Fade), Shock Web, a Shadow Warrior.
      id: 'trapsin',
      name: 'Trapsin',
      first: ['skill:fireTrauma'],
      prefer: ['skill:chargedBoltSentry', 'passive:fcr', 'skill:fireTrauma', 'passive:fade', 'skill:shockField', 'skill:shadowWarrior', 'passive:quickness'],
      attributes: CASTER,
    },
    {
      // D2's martial arts Assassin: Dragon Talon → Dragon Claw (Faster Run/Walk) → Dragon Tail (Claw Mastery) → Dragon
      // Flight (Burst of Speed), Fists of Fire → Claws of Thunder → Blades of Ice (Weapon Block), Tiger Strike →
      // Phoenix Strike (Venom).
      id: 'martial',
      name: 'Martial Arts',
      first: ['skill:dragonTalon', 'skill:tigerStrike'],
      melee: true,
      prefer: ['skill:dragonTalon', 'passive:frw', 'passive:clawMastery', 'skill:fistsOfFire', 'passive:quickness', 'skill:tigerStrike', 'passive:weaponBlock', 'passive:venom', 'skill:cobraStrike'],
      attributes: FIGHTER,
    },
    {
      // D2's blade Assassin (ladder.ts ARCHETYPES): Blade Sentinel → Blade Fury (Quickness) → Blade Shield (Vitality),
      // Claw Mastery, Fade, a Shadow Warrior. Her first point is Fire Blast's, and her rerolls wait for the Sentinel at 6.
      id: 'bladefury',
      name: 'Blade Fury',
      first: ['skill:fireTrauma'],
      coreLevel: REQ_LEVELS.bladeSentinel,
      prefer: ['skill:bladeSentinel', 'passive:quickness', 'passive:vitality', 'passive:clawMastery', 'passive:fade', 'skill:shadowWarrior', 'passive:weaponBlock'],
      attributes: FIGHTER,
    },
    {
      // The boards' Assassin (HOR-4794): martial arts, as the Martial Arts plan, with what its players hold beside it.
      // Fists of Fire → Claws of Thunder (Claw Mastery) → Blades of Ice (Weapon Block), Tiger Strike → Phoenix Strike
      // (Venom), Dragon Talon → Dragon Claw (Faster Run/Walk) → Dragon Tail (Claw Mastery) → Dragon Flight (Burst of
      // Speed), with Fists of Fire, Claws of Thunder, Tiger Strike and Dragon Tail back beside their evolutions; Cobra
      // Strike, Cloak of Shadows and a Shadow Warrior. The balance check's hero.
      id: 'boards',
      name: "The boards' Martial Arts",
      first: ['skill:tigerStrike', 'skill:dragonTalon'],
      melee: true,
      prefer: ['skill:fistsOfFire', 'passive:clawMastery', 'passive:weaponBlock', 'skill:tigerStrike', 'passive:venom', 'skill:dragonTalon', 'passive:frw', 'passive:quickness', 'skill:cobraStrike', 'skill:cloakOfShadows', 'skill:shadowWarrior', 'passive:fade', 'passive:vitality', 'passive:fcr'],
      again: ['skill:fistsOfFire', 'skill:tigerStrike', 'skill:clawsOfThunder', 'skill:dragonTail'],
      attributes: FIGHTER,
    },
    smart(CASTER, ['skill:fireTrauma']),
  ],
  druid: [
    {
      // D2's Wind Druid: Twister → Tornado (Faster Run/Walk) → Hurricane (Cyclone Armor), Arctic Blast, Oak Sage.
      id: 'wind',
      name: 'Wind',
      first: ['skill:firestorm'],
      prefer: ['skill:twister', 'passive:frw', 'passive:cycloneArmor', 'skill:arcticBlast', 'skill:oakSage', 'skill:firestorm', 'passive:spiritKeeper'],
      attributes: CASTER,
    },
    {
      // HOR-498's player: the Wind Druid who takes Werewolf as well (one late point in Werewolf), its card after
      // his spells' in his plan. His spells with a wereform held, measured against the Wind build's.
      id: 'windwolf',
      name: 'Wind + Werewolf',
      first: ['skill:firestorm'],
      prefer: ['skill:twister', 'passive:frw', 'passive:cycloneArmor', 'skill:arcticBlast', 'skill:oakSage', 'skill:firestorm', 'passive:spiritKeeper', 'skill:wearwolf'],
      attributes: CASTER,
    },
    {
      // D2's Fury Werewolf: Werewolf → Fury (Feral Rage), Lycanthropy, Rabies, Hunger, Oak Sage, Werebear → Maul.
      id: 'shapeshift',
      wade: true,
      name: 'Shapeshifter',
      first: ['skill:wearwolf'],
      melee: true,
      prefer: ['skill:wearwolf', 'passive:feralRage', 'passive:shapeShifting', 'passive:rabies', 'passive:hunger', 'skill:oakSage', 'skill:wearbear'],
      attributes: FIGHTER,
    },
    {
      // D2's Summon Druid: Raven → Spirit Wolf (Ravenlore) → Dire Wolf → Grizzly (Vitality), Oak Sage → Heart of
      // Wolverine (Spirit Keeper), Poison Creeper → Carrion Vine (Replenish Life).
      id: 'summon',
      name: 'Summoner',
      first: ['skill:raven', 'skill:plaguePoppy'],
      prefer: ['skill:raven', 'passive:ravenlore', 'passive:vitality', 'skill:oakSage', 'passive:spiritKeeper', 'skill:plaguePoppy', 'passive:replenish'],
      // His points as AUTO STATS spends them: in Strength since HOR-2383, which his beasts fight with (combat.ts power,
      // Might's). `attributes` stays for his gear (isCaster): a weapon's attack-only stats do nothing for them.
      attributes: ['vitality', 'energy'],
      autoStats: true,
    },
    {
      // D2's Fire Druid (ladder.ts ARCHETYPES): Firestorm → Molten Boulder (Cyclone Armor), Fissure → Volcano (Faster
      // Cast Rate) → Armageddon (Fire Claws), Oak Sage.
      id: 'fire',
      name: 'Fire Druid',
      first: ['skill:firestorm'],
      prefer: ['skill:firestorm', 'passive:cycloneArmor', 'skill:eruption', 'passive:fcr', 'passive:fireClaws', 'skill:oakSage', 'passive:spiritKeeper', 'passive:vitality'],
      attributes: CASTER,
    },
    {
      // The boards' Druid (HOR-4794, the main build of tools/balance/second-builds.ts): elements and beasts at once.
      // Twister → Tornado (Faster Run/Walk) → Hurricane (Cyclone Armor) and Fissure → Volcano (Faster Cast Rate) →
      // Armageddon (Fire Claws), Tornado and Volcano back beside them; Firestorm → Molten Boulder, Werewolf → Fury (Feral
      // Rage), Werebear → Maul → Shock Wave (Shape Shifting), Oak Sage → Spirit of Barbs (Spirit Keeper, Replenish
      // Life), Poison Creeper → Solar Creeper, Raven → Summon Grizzly (Ravenlore, Vitality). The balance check's hero.
      id: 'boards',
      name: "The boards' Druid",
      first: ['skill:firestorm'],
      prefer: ['skill:twister', 'passive:frw', 'passive:cycloneArmor', 'skill:eruption', 'passive:fcr', 'passive:fireClaws', 'skill:firestorm', 'skill:wearbear', 'passive:shapeShifting', 'skill:wearwolf', 'passive:feralRage', 'skill:oakSage', 'passive:spiritKeeper', 'passive:replenish', 'skill:raven', 'passive:ravenlore', 'passive:vitality', 'skill:plaguePoppy'],
      again: ['skill:tornado', 'skill:volcano'],
      attributes: CASTER,
    },
    smart(CASTER, ['skill:firestorm']),
  ],
  // D2R's Warlock (HOR-4429): played only where the d2/ folder has his part (playedClasses). His trees as the ladder's
  // archetypes have them (tools/balance/ladder.ts), and his smart pick from Miasma Bolt, his caster's start.
  warlock: [
    {
      // Demon: Summon Goatman → Tainted (Demonic Mastery) → Defiler (Blood Oath), Death Mark → Blood Boil, Consume.
      id: 'demon',
      name: 'Demon Warlock',
      first: ['skill:summonGoatman'],
      prefer: ['skill:summonGoatman', 'passive:demonicMastery', 'passive:bloodOath', 'skill:deathMark', 'skill:consume', 'passive:replenish', 'passive:vitality'],
      attributes: ['vitality', 'energy'],
      autoStats: true,
    },
    {
      // Chaos: Miasma Bolt → Miasma Chain (Faster Cast Rate) → Abyss (Enhanced Entropy), Ring of Fire → Flame Wave
      // (Faster Run/Walk) → Apocalypse (Replenish Life), Sigil: Lethargy.
      id: 'chaos',
      name: 'Chaos Warlock',
      first: ['skill:miasmaBolt'],
      prefer: ['skill:miasmaBolt', 'passive:fcr', 'passive:enhancedEntropy', 'skill:ringOfFire', 'passive:frw', 'passive:replenish', 'skill:sigilLethargy', 'passive:vitality'],
      attributes: CASTER,
    },
    {
      // Eldritch: Cleave → Eldritch Blast (Psychic Ward), Echoing Strike → Blade Warp (Faster Run/Walk) → Mirrored Blades
      // (Levitation Mastery).
      id: 'eldritch',
      name: 'Eldritch Warlock',
      first: ['skill:cleave'],
      prefer: ['skill:cleave', 'skill:echoingStrike', 'passive:psychicWard', 'passive:frw', 'passive:levitate', 'passive:vitality'],
      attributes: FIGHTER,
    },
    {
      // Fire: Ring of Fire → Flame Wave (Faster Run/Walk) → Apocalypse (Replenish Life), and Sigil: Lethargy → Rancor
      // (Telekinesis) → Death (Vitality), as the ladder's fireWarlock. Miasma Bolt is the tree's only level-1 card, so it
      // opens, as in Chaos; the plan then takes the fire line.
      id: 'fireWarlock',
      name: 'Fire Warlock',
      first: ['skill:miasmaBolt'],
      prefer: ['skill:miasmaBolt', 'skill:ringOfFire', 'skill:sigilLethargy', 'passive:frw', 'passive:replenish', 'passive:telekinesis', 'passive:vitality', 'passive:fcr', 'passive:enhancedEntropy'],
      attributes: CASTER,
    },
    smart(CASTER, ['skill:miasmaBolt']),
  ],
};

/** Whether the d2/ folder's warlock.json installs him: a classic install's extraction writes it too, `installed: false`. */
function hasWarlockPart(file: string) {
  if (!existsSync(file)) return false;
  try {
    return JSON.parse(readFileSync(file, 'utf8')).installed === true;
  } catch {
    return false;
  }
}

/**
 * The classes a matrix or check plays by default: the seven, and the Warlock where the d2/ folder it plays on has his
 * part (warlock.json: src/game/classes/warlockInstalled.ts), as a page on it would offer him. Last, so the seven keep
 * their places in the rotations (matrix.ts's mercs and Terror acts go by a class's index).
 */
export function playedClasses(d2 = process.env.D2S_D2_DIR ?? fileURLToPath(new URL('../../public/d2', import.meta.url))): string[] {
  return Object.keys(BUILDS).filter((cls) => cls !== 'warlock' || hasWarlockPart(join(d2, 'warlock.json')));
}

/** A class's build by id. */
export function buildFor(cls: string, id: string): BuildDef | undefined {
  return BUILDS[cls]?.find((b) => b.id === id);
}
