import type { Container, Graphics, Sprite } from 'pixi.js';
import type { FarmLevel } from './acts/cows.ts';
import type { Treasure } from './acts/types.ts';
import type { CodexRun } from './codexDrop.ts';
import type { KeyCode, OrganCode } from './pandemonium.ts';
import type { WorldLabel } from './worldText.ts';
import type { ThiefRoll } from './thief.ts';
import type { Art } from './art.ts';
import type { Attack, HitEffect, MonsterType } from './bestiary.ts';
import type { Belt } from './belt.ts';
import type { CraftWorld } from './craftRun.ts';
import type { StrikeStats } from './strikes.ts';
import type { ClassId, PassiveId, SkillId } from './classes/index.ts';
import type { ClassName, PlayerMode } from './classes/kit.ts';
import type { DamageMeter } from './damageMeter.ts';
import type { Difficulty } from './difficulty.ts';
import type { SpatialGrid } from './grid.ts';
import type { Overdrive } from './overdrive.ts';
import type { RunIds } from './runIds.ts';
import type { SimRandom } from './simRandom.ts';
import type { HeroView } from './heroView.ts';
import type { Item } from './items.ts';
import type { LootAction } from './lootFilter.ts';
import type { HitClass } from './cosmetics.ts';
import type { MissileAnim, MissileLight } from './missiles.ts';
import type { MonsterAura } from './monsterAuras.ts';
import type { QuestRun } from './quests.ts';
import type { MonsterBank } from './monsterBank.ts';
import type { Anim, AnimSet } from './sprites.ts';
import type { TierRun } from './terror.ts';
import type { SiegeRun } from './siege/siege.ts';
import type { Training } from './trainingGround.ts';
import type { MapWalls } from './tristramMap.ts';

/** D2's damage types. Masteries and +skills from gear are kept per type. */
export const ELEMENTS = ['physical', 'fire', 'cold', 'lightning', 'poison', 'magic'] as const;
export type Element = (typeof ELEMENTS)[number];

/** A monster type id: a monstats.txt Id from the catalog (fallen1, andariel) or a hand-tuned FallbackKind (fallen, barrel). */
export type EnemyKind = string;

/**
 * Breakable props share the monster plumbing, but only the hero's kick breaks them (kick.ts). Super uniques and Blood
 * Raven are 'boss'.
 */
export type EnemyRank = 'normal' | 'champion' | 'boss' | 'actBoss' | 'breakable';

/**
 * What a monster is doing, each with its D2 mode: walking (WL), standing (NU), swinging or shooting (A1/A2/S1…),
 * casting a skill (SC/S1…), recoiling from a big hit (GH), or rising from the dead (DT backwards, or S1).
 */
export type EnemyMode = 'walk' | 'idle' | 'attack' | 'cast' | 'hit' | 'rise';

// Skill and passive ids are unions over every class in classes/kits.ts, so a typo is a type error.
export type { ClassId, PassiveId, SkillId };
export type PickupKind = 'xp' | 'potion' | 'rejuvenation' | 'mana' | 'gold' | 'scroll' | 'chest' | 'item';

/**
 * A dual wielder's left-hand blow (Player.leftHand, HOR-4644): what differs from a right-hand one, its weapon's
 * damage-related stats in the right's place.
 */
export interface LeftHand {
  /** Its strike stats less the right hand's (Deadly Strike, Crushing Blow, Life Stolen, Attack Rating's crits...). */
  strikes: Partial<StrikeStats>;
  /** Its blow, elemental shares, physical share and poison, as Player.blow, weaponElements, weaponPhysical and gearPoison are the right hand's. */
  blow?: Player['blow'];
  weaponElements?: Player['weaponElements'];
  weaponPhysical?: Player['weaponPhysical'];
  gearPoison?: Player['gearPoison'];
  /** Rest in Peace less the right hand's. */
  restInPeace: number;
  /** Its procs on striking, on attack and on a kill less the right hand's, by Player.gearSkills' stat. */
  procs: Partial<Record<string, number>>;
}

export interface Player {
  /** Which class is playing; also the prefix of its hit and death sounds (sorceress.hit). */
  cls: ClassName;
  /** Character level: what D2's experience penalty weighs a kill against (experience.ts). */
  level: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  /** World units per second. */
  speed: number;
  /** Her Faster Run/Walk, gear's and the card's, before D2's diminishing returns (frw.ts); none when unset. */
  frw?: number;
  /** The maximum life her gear gives: +Life, Life per Level and +Vitality's (items.ts); none when unset. */
  gearLife?: number;
  /**
   * Of `gearLife`, D2's item maxhp: gear's flat +Life and the Vitality passive's (upgrades.ts). D2's op 11 takes a
   * skill's +% maximum life of it as of her own (life.ts baseLife, HOR-5832); none when unset.
   */
  gearMaxhp?: number;
  /** Her skills' velocity (D2's STAT_VELOCITYPERCENT), in percent, added beside FRW's in one pool (frw.ts); none when unset. */
  velocity?: number;
  /** Life per second. */
  regen: number;
  /** Percent more of `regen` (HOR-5223: gear's Heal Stamina Plus %); none when unset. */
  regenPercent?: number;
  /** A share of her maximum life a second on top of `regen`: the Replenish Life card's (HOR-8669); none when unset. */
  regenShare?: number;
  pickupRadius: number;
  /** Multiplies every skill cooldown; lower is faster. */
  castSpeed: number;
  /**
   * The share of castSpeed that is Faster Cast Rate (HOR-570): gear's (its mana lines' too) and the shared passive's,
   * not a class's own hastes (Warmth, Fanaticism, Meditation, Burst of Speed, the Druid's sun). With ?mana it is what
   * costs mana (overdrive.ts); unset, 1.
   */
  fcrSpeed?: number;
  /** Her Faster Cast Rate total, every source's percent summed, as D2's one stat (fcr.ts addFcr, HOR-746); unset, 0. */
  fcr?: number;
  /**
   * Charsi's Faster Cast Rate (HOR-1269): percent on her base cast rate, outside the pool, lifting the cap by as much
   * (fcr.ts addCastBase, castRateCap); unset, 0.
   */
  castBase?: number;
  /** Gear's +% Damage and shrines: a multiplier on spells, a share added to the physical pool (combat.ts power, HOR-748). */
  might: number;
  /** Damage multiplier for the class's weapon skills (arrows, javelins, swings, throws), from the weapon's Attack Damage. */
  weaponDamage: number;
  /**
   * A hireling's: what his ethereal weapon multiplies his physical blows by, so it gains D2's share (items.ts
   * etherealBlow, set by merc.ts setMercLevel, HOR-8605). Unset, 1: the hero's and any other weapon's.
   */
  etherealBlow?: number;
  /**
   * A skill's Enhanced Damage on weapon blows alone (D2's damagepercent from Heart of Wolverine, HOR-2253): added into
   * a physical blow's pool (combat.ts physicalPool) as D2 adds a skill's to Strength's and gear's, never on spells.
   * None when unset.
   */
  blowDamage?: number;
  /**
   * Dexterity's +% damage on weapon skills (0.6% a point, HOR-748): added with Strength's and gear's +% Damage into one
   * pool on a physical blow, as D2's Dexterity bonus; a multiplier on a weapon skill's other elements. Unset, 0.
   */
  dexDamage?: number;
  /**
   * Strength's share of mastery.physical (+1% a point, gear's, the picks' and the Barbarian's own): a weapon blow takes
   * it by the held weapon's StrBonus (items.ts heldBonus, HOR-1068). Unset, 0.
   */
  strDamage?: number;
  /**
   * Energy's share of every spell element's mastery (+1% a point, gear's and the picks'): a spell's physical hit takes it
   * too (combat.ts spellPower, HOR-1179). Unset, 0.
   */
  energyDamage?: number;
  /**
   * The share of each element's mastery that is D2's own skill-damage pool (HOR-7534): gear's "+% to <Element> Skill
   * Damage" (D2's passive_<element>_mastery) and the Sorceress's masteries' +% damage, which D2 adds together. Kept
   * inside mastery[element] too; combat.ts elementPool multiplies it apart from the rest. Unset, 0.
   */
  elementOwn?: Partial<Record<Element, number>>;
  /**
   * Her D2 maximum mana as the blue globe prints it (mana.ts maxMana: her level's and Energy's, gear's +Mana, Mana per
   * Level and Increase Maximum Mana), kept up by Game each frame of a run: what Energy Shield spends (classes/sorceress.ts
   * shieldMana, HOR-2962). Unset outside a run (the ladder's heroes), where the shield counts her own without gear's.
   */
  manaMax?: number;
  /**
   * What her gear adds to Energy Shield's refill (items.ts gearMana, HOR-4932): Regenerate Mana in percent, Mana Stolen
   * Per Hit in percent, Mana After Each Kill. Kept up by Game each frame of a run without ?mana, beside manaMax; unset
   * outside a run and on a mercenary, whose blows and kills refill nothing.
   */
  manaFuel?: { regen: number; leech: number; afterKill: number };
  /**
   * The held weapon's weapons.txt StrBonus and DexBonus, a hundredth each (items.ts weaponBonus, HOR-1068): the share of
   * Strength's and Dexterity's damage its blows take. Unset with no weapon held: her starting weapon's (heldBonus).
   */
  weaponBonus?: { str: number; dex: number };
  /**
   * The held weapon's D2 item type (weapons.txt type: axe, swor, mace...), set at equip (items.ts applyGear): the
   * Barbarian's masteries count by it (HOR-1102). Unset with no weapon held: her starting weapon's (items.ts heldType).
   */
  weaponType?: string;
  /**
   * With a weapon in each hand (HOR-374): what a blow of the left hand's weapon does next to one of the right's, as its
   * own Attack Damage stands to the right hand's (items.ts offhandShare). Unset with one weapon or none.
   */
  offhand?: number;
  /**
   * With a weapon in each hand (HOR-4644): what a left-hand blow strikes with instead of the right hand's, as D2 counts
   * a weapon's damage-related stats for its own hand's blows alone (items.ts leftHandOf; strikes.ts asLeftHand swaps them
   * in for the blow). Unset with one weapon or none.
   */
  leftHand?: LeftHand;
  /**
   * The share of a weapon blow that is the gear's added fire, cold, lightning and magic damage, by element (HOR-693,
   * items.ts weaponElements): each is resisted on its own, as D2's are, so a physical immune still takes them. Unset
   * with none.
   */
  weaponElements?: Partial<Record<Element, number>>;
  /**
   * The gear's poison (HOR-3566, items.ts applyGear): its dose's average in D2's points and the seconds it lasts, which
   * each weapon blow leaves on the monster it hits as D2's does (strikes.ts strike). Unset with none.
   */
  gearPoison?: { dose: number; seconds: number };
  /**
   * The worn weapon's blow in D2's points (items.ts applyGear): its average damage, the gear's flat added damage, its
   * physical average with Enhanced Damage, and each element's added average. Unset with no gear on.
   */
  blow?: {
    average: number;
    flat: number;
    physical: number;
    /**
     * What skills add rides against (weaponRecipe.ts withElements, HOR-8818): one base's damage (items.ts
     * AURA_REFERENCE_AVERAGE, HOR-9040) raised by the Enhanced Damage, none of the worn base's, gear's +damage or
     * elements, so none of them shrinks it.
     */
    rides?: number;
    /**
     * What the Attack Damage of what skills add rises from (items.ts refreshBlow, HOR-8990): AURA_REFERENCE_AVERAGE
     * (HOR-9040), none of the worn base's, gear's +damage or elements, so none of them lowers it.
     */
    plain?: number;
    elements: Partial<Record<Element, number>>;
    /** The gear's Attack Damage, in percent, and the part of it its elements' flat damage makes (HOR-4502). */
    attackDamage?: number;
    elementDamage?: number;
    /**
     * D2's recipe (HOR-6337, weaponRecipe.ts): the weapon's physical damage in D2's points, its own Enhanced Damage on
     * it and gear's +damage added, and the off-weapon Enhanced Damage the percentage sum takes, as a share. `min` and
     * `max` are that damage's two ends, whose average `physical` is: what the character screen's Weapon Damage shows
     * (HOR-8649, weaponRecipe.ts weaponDamageRange); unset, both are `physical`.
     */
    d2?: { physical: number; offED: number; min?: number; max?: number };
  };
  /**
   * The share of a weapon blow that it would deal without the elements gear, auras and Enchant add to it (items.ts
   * refreshBlow, HOR-4502): what a crit doubles at least (strikes.ts critPart), as D2 adds elements on top of the
   * physical hit. Unset with none.
   */
  weaponPhysical?: number;
  /**
   * A weapon skill's attack rate's parts (HOR-6337 step C, weaponRecipe.ts attackRate): the held weapon's speed
   * (weapons.txt WSM, a weapon in each hand their average), unset with none, and gear's Increased Attack Speed.
   */
  weaponSpeed?: number;
  ias?: number;
  /** Gear's own Faster Cast Rate within Player.fcr (items.ts StatTotals.gearFcr): what a weapon skill's attack rate leaves out. */
  gearFcr?: number;
  /** Damage his auras add to every attack, average D2 points by element (items.ts attackAdds, HOR-1138). */
  attackAdds?: Partial<Record<Element, number>>;
  /** Enchant's fire on every attack, average D2 points, while a hireling's lasts on her (items.ts enchantAdds, HOR-1684). */
  enchantFire?: number;
  /**
   * Enchant's fire on every attack, average D2 points, while one her gear cast lasts (items.ts gearEnchantAdds, HOR-4025:
   * Lava Gout's): D2's one Enchant, so the stronger of it and enchantFire counts.
   */
  gearEnchantFire?: number;
  /**
   * Fire Claws' fire on every weapon blow of the Druid's, average D2 points (items.ts fireClawsAdds, HOR-4942): D2's
   * EMin/EMax at its level with its synergies, added to the blow as gear's fire is. Unset with none.
   */
  fireClaws?: number;
  /**
   * Venom's poison while one her gear cast lasts (HOR-4025, gearHooks.ts venomDose): its dose in D2's points over its
   * 0.4 s, which each weapon blow leaves as gearPoison's is (strikes.ts wounds). Unset with none.
   */
  venomPoison?: { dose: number; seconds: number };
  /** The Attack Damage attackAdds puts on weaponDamage, as a multiplier, so it can be taken off again. */
  attackAddsDamage?: number;
  /** Multiplies incoming damage; Energy Shield lowers it. */
  damageTaken: number;
  /**
   * Damage Reduced, in percent (HOR-747): gear's Damage Reduced and Defense, Charsi's ranks, the skills' and shrines'
   * Defense, summed. D2's: it takes its share off physical hits alone, MAX_DAMAGE_REDUCTION at most (combat.ts
   * physicalTaken); fire, cold, lightning, magic and poison go by her resistances. Unset, 0.
   */
  damageReduced?: number;
  /**
   * Her armour's and charms' Defense in D2's points (HOR-5089: items.ts applyGear), which with a quarter of her
   * Dexterity and her skills' defensePercent is the Defense monsters' attack rating rolls against (defense.ts). Unset, 0.
   */
  defense?: number;
  /** Her skills' +% Defense (D2's skill_armor_percent): Iron Skin, Shout, Defiance, Holy Shield, a form. Unset, 0. */
  defensePercent?: number;
  /** D2's curse_resistance, percent: a monster's curse on her lasts that much less (Fade's, HOR-5213). Unset, 0. */
  curseResist?: number;
  /** Multiplies the physical hits she takes, past her Damage Reduced: Berserk's guard drop (HOR-1101). Unset, 1. */
  physicalExposed?: number;
  /** Damage multiplier per element, from the masteries. */
  mastery: Record<Element, number>;
  /** Extra levels to every skill (+All Skills gear, the Skill shrine). */
  allSkills: number;
  /** Extra levels to skills of one element (+Fire/Cold/Lightning Skills gear, like Magefist's). */
  elementSkills: Record<Element, number>;
  /** Extra levels to the playing class's skill trees, by SkillPage - 1 (+tree skills gear: Fletcher's, Burning...). */
  treeSkills: [number, number, number];
  magicFind: number;
  goldGain: number;
  revives: number;
  hurtFlash: number;
  facingX: number;
  facingY: number;
  /**
   * The way the player last steered her (unit length), and for how long nothing has been held since: skills that move
   * her go this way, never back against it (kit.ts heading, HOR-136). Unlike facing, skills don't turn it.
   */
  steerX: number;
  steerY: number;
  stillFor: number;
  /** Where a click is walking her, or null: what a skill that carries her never takes her past (kit.ts reachAhead, HOR-372). */
  goal: { x: number; y: number } | null;
  /** Seconds into the current animation. */
  animTime: number;
  /**
   * How far into her run cycle she is, in frames: it moves on with the floor she covers rather than the time, so her feet
   * stay planted whatever her pace and heading (heroView.ts runFrames).
   */
  stride: number;
  /**
   * The skill animation playing over the run or idle (D2 mode SC, A1, ...), or null. `cast` marks a skill's plain cast
   * animation (Game.ts animateCast), which a heavy hit cuts short with her get-hit (combat.ts hitRecovery) as D2's does.
   */
  action: { mode: PlayerMode; time: number; duration: number; cast?: true } | null;
  /** A class's chance to slip a monster's hit (the Amazon's Dodge): run before each hit lands; true means it missed. */
  avoidHit?: (world: World, damage: number, melee?: Enemy) => boolean;
  /**
   * What happens once a hit has landed on her (HOR-2581, combat.ts takeHit): each by its key, so one source sets its
   * own once. `taken`: the life it took; `by`: the monster that struck, when one did.
   */
  onStruck?: Record<string, (world: World, taken: number, element: Element | null, by: Enemy | null, blow: Blow | null) => void>;
  /**
   * Takes its share of a hit that's through her resistances and Absorb before her life does, and returns what it took:
   * the Sorceress's Energy Shield, from her mana (HOR-2255, classes/sorceress.ts), the Necromancer's Bone Armor
   * (HOR-4164) and the Druid's Cyclone Armor, of fire, cold and lightning alone (HOR-5085), each a layer of absorbs.ts's.
   * `element` is the hit's (null for physical). Unset, none.
   */
  absorbHit?: (world: World, damage: number, element?: Element | null) => number;
  /**
   * D2's resistances, in percent by element: gear's and the Paladin's resist auras' added up, as D2 adds them, before
   * the cap (combat.ts resisted). Unset is 0.
   */
  resist?: Partial<Record<Element, number>>;
  /** +% to Maximum Resist by element, past D2's 75%: gear's and the resist auras'. Unset is 0. */
  maxResist?: Partial<Record<Element, number>>;
  /**
   * Akara's Antidote and Thawing Potions drunk (HOR-3298, potionStates.ts): the seconds each one's state has left, its
   * resistances in `resist` and `maxResist` meanwhile. Unset or absent, none.
   */
  potionStates?: Partial<Record<'antidote' | 'thawing', number>>;
  /**
   * The Necromancer's Lower Resist, in D2's percent: what it takes off every monster's fire, cold, lightning and poison
   * resistance, a fifth of it off an immune's (combat.ts resistance, HOR-449). Unset is 0.
   */
  lowerResist?: number;
  /**
   * -% to Enemy Resistance by element, in D2's percent: gear's, the masteries' (D2's passive_cold_pierce, the same
   * stat) and Charsi's ranks (HOR-1269), her physical too. Off a monster's resistance once curses and auras have lowered it, a fifth of it off what still stands
   * at 100 or more (combat.ts heroLowered, HOR-732, HOR-2408). Unset is 0.
   */
  pierce?: Partial<Record<Element, number>>;
  /**
   * D2R's Sunder Charms she carries (HOR-9458), a count per element: while any is, a monster immune to that element is at
   * 95% instead, and what lowers it after still lands at a fifth (combat.ts sundered). Her hireling's and summons' hits
   * take hers, as D2R 2.5's. Unset is none.
   */
  sunder?: Partial<Record<Element, number>>;
  /** Runs when a monster's melee blow reaches the hero, with the damage it carries (the Paladin's Thorns hurts it back). */
  onMeleeHit?: (world: World, attacker: Enemy, damage: number) => void;
  // Gear's D2 properties (items.ts applyGear, HOR-164); unset is none.
  /** Attacker Takes Damage, by element, in D2 points: what a monster that strikes the hero in melee takes back. */
  thorns?: Partial<Record<Element, number>>;
  /** Life after each Kill, in this game's life (D2's points at LIFE_SCALE). */
  lifeAfterKill?: number;
  /** Gear's Life after each Demon Kill, on top of Life after each Kill when the kill is a demon (HOR-754). */
  lifeAfterDemonKill?: number;
  /** Cannot Be Frozen, counted by the items that give it: no chill, no freezing. */
  cannotBeFrozen?: number;
  /** Half Freeze Duration, counted by the items that give it: chills and freezes on her last half as long (HOR-754). */
  halfFreeze?: number;
  /**
   * Gear's Poison Length Reduced by N%, its points added up (unset is 0): the difficulty's penalty goes in before D2's
   * bounds, as a poison lands (playerAfflictions.ts poisonLength, HOR-1058).
   */
  poisonLengthReduced?: number;
  /** Extra levels to single skills and passives, by id ("+3 to Fire Bolt", "+3 to Iron Skin"). */
  skillLevels?: Partial<Record<string, number>>;
  /** The skill modifier turned on for each skill, by skill id: the option's id (skillMods.ts, HOR-2581). Unset is none. */
  skillMods?: Partial<Record<string, string>>;
  /**
   * Each learned passive's level its apply() has the hero at now: learned plus gear's +skills (upgrades.ts syncPassives,
   * HOR-386). Unset is none.
   */
  passiveLevels?: Partial<Record<string, number>>;
  /**
   * The passives gear's procs and charges have given her for now, at this game's level (gearSkills.ts, HOR-1028:
   * Enchant, Venom, Fade, Lower Resist); syncPassives puts each at it while it's above her own. Unset is none.
   */
  gearPassives?: Partial<Record<string, number>>;
  /**
   * The same passives' D2 levels, the items' own (Infinity's level 21 Cyclone Armor), for what goes by D2's level rather
   * than this game's (HOR-5261: Cyclone Armor's absorb). A mercenary's, his gear's (gearSkills.ts mercBody). Unset is none.
   */
  gearPassiveD2?: Partial<Record<string, number>>;
  /**
   * The Paladin's auras lifting her that aren't her own passives' (classes/paladin.ts AuraSource, HOR-1691): her gear's,
   * and another unit's she stands within reach of, at this game's level; syncPassives puts each at it while it's above
   * her own, as D2 never stacks an aura on itself. Unset is none.
   */
  auraLifts?: Partial<Record<string, number>>;
  // The rest of gear's D2 properties (HOR-171); unset is none.
  /** D2's Dexterity: the class's, the run's points and gear's. Blocking goes by it. */
  dexterity?: number;
  /** +/- to Light Radius, in D2's subtiles on the hero's own 13. */
  lightRadius?: number;
  /** D2's block: the shield's Chance to Block (its own, the class's and Increased Chance of Blocking); 0 without a shield. */
  block?: number;
  /**
   * The Assassin's Weapon Block: her chance to turn a monster's hit aside with any weapon or none (assassin.ts, HOR-3920),
   * held to MAX_WEAPON_BLOCK when rolled (combat.ts weaponBlockChance). Apart from the shield's block; unset is none.
   */
  weaponBlock?: number;
  /** Chance to Block a skill adds to the shield's (the Paladin's Holy Shield), before Dexterity and level weigh it. */
  skillBlock?: number;
  /** Runs when the hero's shield turns a blow or missile aside (combat.ts blockHit): Holy Shield smites back. */
  onBlock?: (world: World) => void;
  /** Faster Block Rate, as a percent. */
  fasterBlock?: number;
  /** Frames a direction in the hero's block animation (BL), which D2's block lasts by (combat.ts blockHit). */
  blockFrames?: number;
  /** Frames a direction in the hero's get-hit animation (GH), which her flinch lasts by (combat.ts hitRecovery); unset: none. */
  getHitFrames?: number;
  /** Faster Hit Recovery, as a percent (HOR-1367): a charm's of Balance, a unique's item_fastergethitrate. */
  fhr?: number;
  /** Fire, Cold and Lightning Absorb: flat (D2 points), percent, and per character level (eighths of a point). */
  absorb?: Partial<Record<Element, { flat: number; percent: number; perLevel: number }>>;
  /**
   * The share of each element's damage that lands on him his auras' Absorb option heals (HOR-7077: the Paladin's resist
   * auras and Salvation, paladin.ts auraMods), what his hits heal and the Defense page shows. Unset with none.
   */
  auraAbsorb?: Partial<Record<Element, number>>;
  /** Magic Damage Reduced by N, in D2 points. */
  magicReduced?: number;
  /** Multiplies what monster missiles do to her (Defense vs. Missile). Unset is 1. */
  missileTaken?: number;
  /** Multiplies what a monster's melee blow does to her (Defense vs. Melee, HOR-1019). Unset is 1. */
  meleeTaken?: number;
  /** Increase Maximum Life N%, the gear's sum: its share of her own life she has lent (items.ts applyGear, HOR-1019). */
  lifePercent?: number;
  /** +N% to Experience Gained, the gear's sum and Charsi's (HOR-1269), beside the Experience Shrine's (experience.ts experienceGained). */
  addExperience?: number;
  /** +N% life from a healing potion, Charsi's Potion Healing (HOR-1269, pickups.ts drink); unset, none. */
  potionHealing?: number;
  /** Slain Monsters Rest in Peace, counted by the items that give it. */
  restInPeace?: number;
  /** D2R's chance (%) for finishing moves to not consume charges, the gear's sum (HOR-7670: Mosaic). Unset is none. */
  chargeKeep?: number;
  /** Procs, charges and auras the gear brings, by their stat (gearSkills.ts): chance, charges or aura level. */
  gearSkills?: Partial<Record<string, number>>;
  /** The skills her gear casts that the player rested (gearRest.ts, HOR-4539): they cast nothing. Unset is none. */
  restedGear?: readonly string[];
  /**
   * A mercenary's body, not a hero's (HOR-1680, merc.ts): the audio key prefix of his hit and death sounds
   * (`hireling.rogue`). A hit on him (combat.ts takeHit) is his alone: no death screen, no flinch, no rumble, none of
   * her gear's procs. Unset on the hero.
   */
  hireling?: string;
  /**
   * A summon's body, not a hero's or a mercenary's (HOR-5200, summonBodies.ts): what a monster's blow or missile landing
   * on it does, the summon's life by its own rules, in place of all of combat.ts takeHit. It is a hireling too, so it
   * takes none of her afflictions. Unset on the hero and on him.
   */
  summoned?: (world: World, amount: number, physical: boolean, element: Element | null, kind: Blow['kind'] | null) => void;
  /**
   * The hero a mercenary's body fights for (merc.ts bringMerc): his kills' drops roll with her Magic Find on top of his
   * and her class's items (pickups.ts dropFind, HOR-4503). Unset on the hero.
   */
  owner?: Player;
  /**
   * A mercenary's life scale (merc.ts setMercLevel): LIFE_SCALE times his stage's share of hireling.txt's life
   * (mercLifeShare), what a D2 point of life is to his body, for the potions he drinks (pickups.ts drink, HOR-2869).
   */
  lifeScale?: number;
  /** The hero drawn in D2 layers wearing the equipped gear; its `shadow` is the hook for a lighting pass. */
  sprite: HeroView;
}

/** A mercenary as the monsters see him (World.merc): his Player, struck as the hero's is, and whether he stands. */
export interface MercBody {
  player: Player;
  /** Up and fighting: not dead, not yet to join (merc.ts). */
  standing: boolean;
  /** The world time he fell, in this run; unset while he hasn't (the harness reads it). */
  fellAt?: number;
}

/** Resistances a curse or an aura takes off a monster, in D2's percent by element, until world time `until`. */
export interface Lowering {
  by: Partial<Record<Element, number>>;
  until: number;
}

/**
 * What the hero's side has dealt this run (combat.ts noteDealt, noteLowering, HOR-3409): what a Terror tier's boss reads
 * to tell an elite she can hurt from one she can't (combat.ts canHurt).
 */
export interface Dealt {
  /**
   * Each element her side has dealt (hers, her mercenary's, her summons'), with each way its dealer's own lowering cut
   * it as it was dealt: Lower Resist and -% to Enemy Resistance, in D2's percent.
   */
  elements: Partial<Record<Element, { lowerResist: number; pierce: number }[]>>;
  /** The most a curse (Amplify Damage, Decrepify) took off a monster's resistance this run, by element. */
  curse: Partial<Record<Element, number>>;
  /** The most an aura (Conviction, hers, her gear's or her mercenary's) took off a monster's resistance this run, by element. */
  aura: Partial<Record<Element, number>>;
}

export interface Enemy {
  /**
   * Who a Taunt called it out to (HOR-1685, the Barbarian's and a hireling Barbarian's): it goes for that one alone, the
   * hero or her mercenary, whichever is nearer (enemies.ts mercAim). Unset: the nearer of them.
   */
  tauntedBy?: Player;
  kind: EnemyKind;
  type: MonsterType;
  rank: EnemyRank;
  /** One of D2's containers among the scenery (scenery.ts updateContainers, HOR-1117): objects.txt's OperateFn. */
  opens?: number;
  /** Shown on the boss bar. */
  name: string | null;
  /**
   * D2's random unique (stage.ts, HOR-358): a 'boss' that walks at its own kind's pace, as D2's do, not at the hero's
   * as a named one comes for her.
   */
  randomUnique?: boolean;
  /** D2 monster mods (strong, fast, curse, fire, cold, lightning, resist, spectralhit) and champion flavours. */
  mods: string[];
  /**
   * Its own resistances where its mods raise them (randomUniques.ts modResists, HOR-455: Fire Enchanted's +75% fire),
   * in place of its type's (combat.ts resistance); unset, its type's.
   */
  resists?: Partial<Record<Element, number>>;
  /** Aura Enchanted's aura it bears (monsterAuras.ts, HOR-455). */
  aura?: MonsterAura;
  /** Mana Burn (HOR-455): the D2 mana each of its blows drains (enemies.ts manaDrain); unset, none. */
  manaBurn?: number;
  /**
   * What its Enchanted bursts go by (combat.ts, HOR-1241), for a unique that has one: its D2 level, what a D2 point of
   * damage is here (its hit share and a Terror tier's climb), and its D2 life (its type's, before its unique's share).
   * Never its might: D2 casts them as missiles of their own.
   */
  enchanted?: { level: number; point: number; life: number };
  /** The look its animations come from (a super unique's own colours), or null for fallback art. */
  look: string | null;
  /** A super unique's own look it came before (HOR-633): what dress puts it in once that's in, ahead of its kind's. */
  dressAs?: string;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  /**
   * The life it came with on top of its D2 life (monstats, its rank and mods): its act's `/players` (difficulty.ts
   * playersLife), an act boss's own toughening (enemies.ts lifeScale). Corpse Explosion goes by the D2 life
   * (classes/necromancer.ts).
   */
  toughness: number;
  /**
   * Its D2 life at its level (HOR-5259): its kind's monstats life where it stands (a Terror tier's level, the farm's),
   * none of its rank's, a unique's minion's or its mods' share. What D2's Corpse Explosion blows up
   * (classes/necromancer.ts). Unset on a monster from before it: its maxLife over its toughness.
   */
  d2Life?: number;
  /**
   * Its D2 level on Normal's scale where its area sets it below or above its monstats Level (the Moo Moo Farm's climb,
   * HOR-375, acts/cows.ts farmScale); unset, its monstats Level (`type.level`).
   */
  level?: number;
  /**
   * The levels an act boss or a super unique rose to meet the hero, D2R's Terror Zone rule (HOR-456, enemies.ts
   * meetHerLevel): its monster level, experience and drops go by its own level plus these. Unset, none.
   */
  lift?: number;
  speed: number;
  /** Multiplies its attacks' damage (rank, mods, how late in the run). */
  might: number;
  /**
   * The part of `might` that is D2's +% damage (Extra Strong, Berserker, an aura's Might or Fanaticism, and an elite's
   * own ×1.5 or ×1.25, HOR-2834), which its elements and a skill missile's own damage don't take (enemies.ts
   * elementalMight). Unset, 1.
   */
  boost?: number;
  /**
   * Every cut on its blows now multiplied together (the Necromancer's curses, Taunt), before D2's floor
   * (afflictions.ts bluntBlows): what `might` and `damage` carry of it is never less than BLUNT_FLOOR. Unset, 1.
   */
  blunted?: number;
  /**
   * The share its attack rating keeps under an item's Taunt (HOR-5884: D2's −5% and −2% a level, skills.txt Taunt
   * aurastat item_tohit_percent), which defense.ts monsterAttackRating multiplies in. Unset, 1.
   */
  aimKept?: number;
  /** What one of its hits does, for whatever it fights besides the player (summons it crowds). */
  damage: number;
  /** Multiplies the damage it takes (the Ancients' Shout; Magic Resistant and Stone Skin are resistances, HOR-455). */
  /** The Defense -N to Monster Defense per Hit has taken off it, in D2 Defense, up to all of it (strikes.ts, HOR-754). */
  defenseLost?: number;
  /**
   * The share of its Defense an item's Cloak of Shadows takes off until `until` (HOR-5884: skills.txt aurastat
   * skill_armor_percent, −15% and −3% a level), which strikes.ts defenseBonus reads as D2's lower Defense.
   */
  defenseCut?: { by: number; until: number };
  resist: number;
  /** Multiplies how fast it attacks and casts (Extra Fast, Fanatic). */
  haste: number;
  xp: number;
  /**
   * Walks straight along this instead of chasing the player: a swarm's flight, or a heading a cry, a curse or gear
   * steers it along for a while (flight, blindness, confusion) and gives back.
   */
  heading: { x: number; y: number } | null;
  /** It came as a swarm, flying along its heading for good (stage.ts), so it's dropped once left behind (field.ts leftBehind). */
  swarm?: boolean;
  tint: number;
  /** Its D2 animations by mode, or null for a placeholder shape. */
  anims: AnimSet | null;
  mode: EnemyMode;
  /** The animation the mode plays (null while walking: the walk cycle follows movement), and for how long. */
  anim: Anim | null;
  modeTime: number;
  /** The attack or skill being played, and the last frame of it whose events (hit, missile) have gone off. */
  attack: Attack | null;
  skill: string | null;
  frame: number;
  direction: number;
  animTime: number;
  attackCooldown: number;
  /** Seconds to its next skill (shot, raise, spawn, nova). */
  skillCooldown: number;
  /** Behaviour clock: a hawk's retreat, a ranged monster's strafe. */
  aiTime: number;
  /** A super unique's minion follows its leader's mods. */
  leader: Enemy | null;
  /** Its area is behind the player (its look is being unloaded): it backs off and leaves once off-screen. */
  retiring: boolean;
  /** The act boss has fallen: world time it falls in the act's last wave, leaving only its experience (HOR-489, stage.ts). */
  fallsAt?: number;
  /** World time it arrived: elites keep their art for a while after (stage.ts). */
  born: number;
  /**
   * The Search for Cain waits on its fall (HOR-2094, cainSearch.ts SearchWatch): Treehead for the Scroll, Rakanishu for
   * the stones. It holds its ground as the Cow King does (stage.ts staying), so it never backs off before it's slain.
   */
  questHeld?: boolean;
  /**
   * The act time its area ends (an event's `holds`, stage.ts): while the hero's ground is short of it, it holds its
   * ground as questHeld does (HOR-5167: the Ancients on the Arreat Summit).
   */
  holdsTill?: number;
  chilledFor: number;
  /** Knocks from a missile's Knockback it took lately, and the world time of the last (strikes.ts missileKnock). */
  missileKnocks?: number;
  missileKnockedAt?: number;
  hitFlash: number;
  /** The class of the last hit it took (cosmetics.ts HitClass), whose overlay its flinch, knockback or death shows. */
  lastHit?: HitClass | null;
  /**
   * Multiplies the damage it takes, of every element alike: Battle Cry's and Inner Sight's lowered guard. It never
   * breaks an immunity (HOR-449). Unset means 1.
   */
  damageTaken?: number;
  /**
   * What lowers its resistances (combat.ts resistance, HOR-449): the curse it carries (Amplify Damage, Decrepify), an
   * aura it stands in (Conviction) and Lower Resist a mercenary's gear cursed it with (`resist`, HOR-4025: Medusa's
   * Gaze), in D2's percent by element, each until a world time.
   */
  lowered?: { curse?: Lowering; aura?: Lowering; resist?: Lowering };
  /**
   * D2's Slow Missiles cursed on it by the hero's gear as it came off (gearSkills.ts dropGearCurses, HOR-8237): the
   * item's level here, and until when. The missiles it fires slow as hers did while she wore it (amazon.ts slowMissiles).
   */
  missilesSlowed?: { level: number; until: number };
  /** Multiplies it again: an act boss that has outlasted its fight takes ever more (stage.ts). Unset means 1. */
  doom?: number;
  /** Brought by a boss's skill (Baal's clone and tentacles): it leaves no experience, chest, gold or gear. */
  summoned?: boolean;
  /** Leaves this missile instead of a body when it dies (Baal's clone vanishing). */
  vanish?: string;
  /** Its own D2 treasure class, dropped in place of its rank's usual item (the Cow King's, HOR-215). */
  treasure?: Treasure;
  /** Struck by gear's Prevent Monster Heal: no priest heals it again. */
  noHeal?: boolean;
  /** Slain under gear's Slain Monsters Rest in Peace: it leaves no corpse for anything to raise, eat or blow up. */
  restInPeace?: boolean;
  /**
   * The treasure thief (HOR-2552, thief.ts): he runs his own course (ThiefChase), not the field's monster loop, no hit
   * takes more than THIEF_HIT_CAP of his life, and caught he pays his gold and item rolls (payThief).
   */
  thief?: true;
  /** Krampus (HOR-9088, krampus.ts): felled with his loot, a present for the Stolen Presents (World.krampusFell). */
  krampus?: true;
  /**
   * The Diablo Clone (HOR-406, clone.ts): no wave counts him nor does the boss wait on him (terrorWaves.ts), his
   * Armageddon is his alone (enemies.ts geddonFalls), and slain he drops Annihilus (combat.ts, `cloneSlain`).
   */
  clone?: true;
  /** The Pandemonium key a super unique holds (HOR-6157, pandemonium.ts): the Countess's, the Summoner's, Nihlathak's. */
  key?: KeyCode;
  /**
   * A Pandemonium level's uber (HOR-6176, acts/pandemonium.ts): the organ he drops, every time and alone (combat.ts).
   * No doom ever takes him.
   */
  organ?: OrganCode;
  /** One of Uber Tristram's three Prime Evils (HOR-6185, uberTristram.ts): he holds his ground, and his fall is said. */
  prime?: true;
  /** One of Tools of the Trade's smiths (HOR-8111, craftRun.ts smithsCome): the final fight's. */
  smith?: true;
  /** One of their minions (HOR-6185): no experience. */
  uberMinion?: true;
  /** It drops nothing as it dies (HOR-6185: a demon hole's pit lords, D2's UNITFLAG_NOTC). */
  noDrop?: true;
  /**
   * A training ground's target dummy (HOR-3185, trainingGround.ts): it stands where it was put, facing the hero, and
   * never walks, attacks, casts or is shoved. Slain, the training ground stands it up again.
   */
  dummy?: true;
  /**
   * An unkillable dummy (HOR-8670, trainingGround.ts, combat.ts undyingLife): a hit that would take its last life fills it again,
   * what it took past it carried over, and the meter counts the hit whole.
   */
  undying?: true;
  /**
   * One of a Terror tier's waves (HOR-3067), not the act's own events or an elite pack that came by her kills: what the
   * waves count, and the HUD's "left" (terrorWaves.ts, HOR-3529).
   */
  ofWave?: true;
  dead: boolean;
  sprite: Sprite;
}

/** A missile a monster fired at the player (arrows, Shaman fire, Andariel's poison). */
export interface HostileMissile {
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  effect: HitEffect | null;
  /** Seconds left. */
  life: number;
  age: number;
  /** Charged bolts wander. */
  jitter: boolean;
  /** How it homes in on the player, D2's guided way (a Bone Spirit: monsterMissiles.ts GUIDED), or null to fly straight. */
  guided: { every: number; near: number; far: number } | null;
  /** Seconds to its next turn toward the player, when guided. */
  retarget: number;
  /** The monster that fired it: a guided missile dies with it, as D2's do. */
  owner: Enemy | null;
  /** The monster it's put down to when it hits her (deathCause.ts, HOR-963): its owner, or whose nova or burst it is. */
  shooter: Enemy | null;
  /** Mods of whoever fired it (a Cold Enchanted archer's arrows chill). */
  mods: string[];
  /** Its hit is magic (a Bone Spirit's), not physical: no resistance or curse changes it. */
  magic: boolean;
  anim: MissileAnim | null;
  dead: boolean;
  sprite: Sprite;
}

/** A fallen monster a shaman can raise for a while, where it fell. */
export interface Remains {
  type: MonsterType;
  look: string | null;
  x: number;
  y: number;
  /** When it died. */
  at: number;
  corpse: Corpse | null;
  taken: boolean;
}

/** What monsters have done to the player: Andariel's poison, a Cold Enchanted chill, a Cursed boss's Amplify Damage. */
export interface Afflictions {
  poison: { dps: number; left: number };
  chill: number;
  /**
   * Seconds frozen solid: no walking at all. Always 0 since HOR-8238, as D2 1.14d never freezes a player (a monster's
   * freeze only chills the hero, playerAfflictions.ts freezePlayer); kept so the state's shape and its checksum hold.
   */
  frozen: number;
  amplify: number;
  /** An Oblivion Knight's Decrepify: slowed, and physical hits do half again as much. */
  decrepify: number;
  /**
   * Monsters' auras on her (monsterAuras.ts, HOR-455), while she stands in one and a moment after (the seconds left):
   * Conviction's cut to her fire, cold and lightning resistance and Holy Freeze's share off her pace, in D2's percent.
   */
  conviction?: number;
  convictionLeft?: number;
  holyFreeze?: number;
  holyFreezeLeft?: number;
  /** Mana Burn's drain since her skills last felt it, as a share of a D2 mana pool (skills.ts updateSkills). */
  manaBurnt?: number;
  /** Seconds the HUD's debuff row still shows Mana Burn after its last blow (HOR-1722, debuffs.ts). Unset, 0. */
  manaBurnShown?: number;
  /**
   * Seconds a spider's web still slows her (HOR-1067): D2's "slowed" state (skills.txt SpiderLay auratargetstate), not
   * cold. No tint, and Cannot Be Frozen doesn't stop it. Unset, 0.
   */
  webbed?: number;
}

export interface Projectile {
  /** VIDEO OPTIONS' SKILL EFFECTS for the hero's (effects.ts effectAlpha), which its light on the floor takes too (HOR-4732). */
  alpha?: number;
  /** Whatever fired it (a skill id, 'iceShard'); its hit sound is `${sound}.hit`. */
  kind: string;
  /** Audio key prefix of its hit sound; defaults to `kind`. */
  sound: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** 0 means it never collides (the Frozen Orb itself; its shards do the damage). */
  damage: number;
  /** Seconds left. */
  life: number;
  /** Extra monsters it can pass through. */
  pierce: number;
  /** Seconds of chill applied on hit. */
  chill: number;
  /** Per-kind behaviour clock: Charged Bolt jitter, Frozen Orb shard emission. */
  timer: number;
  /** Damage of the projectiles this one spawns (Frozen Orb shards). */
  childDamage: number;
  hits: Set<Enemy>;
  dead: boolean;
  sprite: Sprite;
  /** D2 missile art facing the way it flies, or null for a placeholder shape. */
  anim: MissileAnim | null;
  /** Seconds since it was fired. */
  age: number;
  /** Runs every frame before it moves (Charged Bolt's jitter, Frozen Orb's shards). */
  onFly: ((world: World, p: Projectile, dt: number) => void) | null;
  /** Runs when its time runs out, not when it's used up on a hit (Frozen Orb's last burst). */
  onExpire: ((world: World, p: Projectile) => void) | null;
  /** Runs on each monster it hits, after the hit (the Warlock's Miasma Bolt leaving its cloud, HOR-4429). */
  onHit?: (world: World, p: Projectile, e: Enemy) => void;
  /** The element of the skill that fired it (World.element), for immunities. */
  element?: Element | null;
  /** What dealt it, for the balance probe (World.source). */
  source?: string | null;
  /** Whether an ally of hers dealt it (World.ally). */
  ally?: boolean;
  /** The share of its hits a skill modifier's Split or Ricochet left it (skillMods.ts, World.share); unset is whole. */
  share?: number;
  /** A fire()d projectile's hit, before its crit (strikes.ts fire): kept on it so a Split or Ricochet carries it on. */
  strike?: number;
  /** Made by a Split or Ricochet (skillMods.ts): it never splits again. */
  fork?: boolean;
  /** Ricochets it has left (skillMods.ts). */
  bounces?: number;
  /** Who cast it when that wasn't the hero (World.acting, HOR-1680): its hits are his, world.player while they land. */
  caster?: Player;
  /**
   * The share of its damage it adds against an undead and again against a demon (missiles.txt damage function 5's
   * dParam1 and dParam2, as percentages: Blessed Hammer's 50 and 50, HOR-2843). Unset, none.
   */
  bane?: number;
}

/** An expanding circle that hits everything it passes (Nova). */
export interface Ring {
  /** Optional visual deceleration and fade after the last damaging tick. */
  coast?: { seconds: number; alpha: number };
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  damage: number;
  color: number;
  hits: Set<Enemy>;
  dead: boolean;
  /** A placeholder Graphics circle, or a ring of D2 nova missiles when `anim` is set. */
  gfx: Container;
  anim: MissileAnim | null;
  /** The element of the skill that made it (World.element). */
  element?: Element | null;
  /** What dealt it, for the balance probe (World.source). */
  source?: string | null;
  /** Whether an ally of hers dealt it (World.ally). */
  ally?: boolean;
  /** The share of its hits a skill modifier's Split or Ricochet left it (skillMods.ts, World.share); unset is whole. */
  share?: number;
  /** Who cast it when that wasn't the hero (World.acting, HOR-1680): its hits are his, world.player while they land. */
  caster?: Player;
}

/** Burning ground that hurts whatever stands in it (Blaze, Fire Wall, Meteor). */
export interface Zone {
  x: number;
  y: number;
  radius: number;
  /** Per tick. */
  damage: number;
  life: number;
  tick: number;
  dead: boolean;
  /** A placeholder Graphics disc, or D2 flames when `anim` is set. */
  gfx: Container;
  anim: MissileAnim | null;
  /** Seconds since it caught fire. */
  age: number;
  /** Frames the flames' loops are shifted by, so neighbouring fires don't flicker in step. */
  phase: number;
  /** The opacity it draws at under its fade: VIDEO OPTIONS' SKILL EFFECTS for the hero's (effects.ts effectAlpha). */
  alpha?: number;
  /** The element of the skill that set it (World.element). */
  element?: Element | null;
  /** What dealt it, for the balance probe (World.source). */
  source?: string | null;
  /** Whether an ally of hers dealt it (World.ally). */
  ally?: boolean;
  /** The share of its hits a skill modifier's Split or Ricochet left it (skillMods.ts, World.share); unset is whole. */
  share?: number;
  /** Who cast it when that wasn't the hero (World.acting, HOR-1680): its hits are his, world.player while they land. */
  caster?: Player;
  /** Ground that moves (HOR-2581, effects.ts spawnZone): with a unit it stays on (a Mantle), or at its own speed. */
  follow?: { x: number; y: number };
  vx?: number;
  vy?: number;
  /** Still ground drawn once where another of it lies under it (ZoneGround.once, HOR-9524): a re-laid sigil's glyph. */
  once?: true;
  /** What it does to each monster the first time it stands in it, beside or in place of its ticks (Static Ground). */
  touch?: { run: (world: World, e: Enemy) => void; touched: Set<Enemy> };
  /** Its art plays round and round, an aura's way, where a one-shot animation would stop on its last frame (HOR-2581). */
  cycle?: true;
  /** Its placeholder disc's own colour (ZoneGround.color, no `anim`): two riding one unit show one copy (HOR-9379). */
  color?: number;
}

/** A drawing that fades out and does nothing else. */
export interface Flash {
  life: number;
  maxLife: number;
  dead: boolean;
  gfx: Graphics;
  /** The opacity it draws at under its fade: VIDEO OPTIONS' SKILL EFFECTS for the hero's (effects.ts effectAlpha). */
  alpha?: number;
}

/** A client-side D2 missile or overlay: pure show (explosions, hit overlays, lightning, falling meteors) that never hits anything. */
export interface Missile {
  anim: MissileAnim;
  direction: number;
  /** Seconds since it appeared; negative while it waits to. */
  time: number;
  /** Seconds it lasts; looping animations cycle until then. */
  duration: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rides along with this monster or the player instead of staying put. */
  follow: { x: number; y: number } | null;
  /** Circles its pivot instead of flying straight (effects.ts MissileOptions.orbit): where it is on it, and how fast. */
  orbit: { x: number; y: number; radius: number; angle: number; spin: number; lift: number } | null;
  dead: boolean;
  sprite: Sprite;
  /** A cue lit before the fight's missiles (HOR-5775: the act's red portal), so a busy fight never puts its light out. */
  cue?: true;
  /** VIDEO OPTIONS' SKILL EFFECTS for the hero's (effects.ts effectAlpha), which its light on the floor takes too (HOR-4732). */
  alpha?: number;
}

/** A death animation left behind by a killed monster. */
/**
 * A body on the ground (or a broken barrel, an opened chest), playing its death and then lying there as D2 leaves its
 * dead lying (effects.ts updateCorpses). `dead` is when its picture is gone; `spent` when it no longer counts as a
 * corpse to the game's rules (a shaman raising it, a Corpse Explosion, a vine eating it), which is two seconds after
 * its death has played, or once something took it: as long as bodies lay before HOR-199, so those rules play as they
 * did while the body lies on.
 */
export interface Corpse {
  anim: Anim;
  direction: number;
  time: number;
  dead: boolean;
  spent?: boolean;
  /** Its `time` when it began to fade (left far behind, the oldest of too many, or past its stay); unset while it lies. */
  fadeFrom?: number;
  /** Drops to the floor layer, under the living, once its death has played (a body, a broken barrel); a chest keeps its own. */
  floor?: boolean;
  /**
   * What it lies as once its death has played: D2's dead mode, DD (HOR-3018); unset, DT's last frame. Set until then:
   * the body then takes it as its `anim` (effects.ts updateCorpses), and monsterBank.ts holds it as the body's till then.
   */
  lying?: Anim;
  /** Seconds its death took, once it lies in DD (its `anim` then DD's, no longer the death's). */
  played?: number;
  sprite: Sprite;
}

/**
 * A monster's blow landing on her (HOR-2581, combat.ts asBlow): melee or a missile. Its parts (the blow, its element,
 * each Enchanted share, an aura's element) are each a takeHit, and `first` is the first that hurt; damage that is no
 * blow (an aura's tick, a Fire Enchanted death blast) has none. What answers a blow (Player.onStruck) answers it once.
 */
export interface Blow {
  kind: 'melee' | 'missile';
  first: boolean;
}

export interface Timer {
  at: number;
  run: () => void;
  /** The element of the skill that scheduled it (World.element). */
  element?: Element | null;
  /** What dealt it, for the balance probe (World.source). */
  source?: string | null;
  /** Whether an ally of hers dealt it (World.ally). */
  ally?: boolean;
  /** Who cast it when that wasn't the hero (World.acting, HOR-1680): its hits are his, world.player while they land. */
  caster?: Player;
}

export interface Pickup {
  kind: PickupKind;
  x: number;
  y: number;
  value: number;
  magnet: boolean;
  dead: boolean;
  sprite: Sprite;
  /** A D2 drop animation still in the air; once it lands the sprite rests on its last frame. */
  /**
   * Its drop animation as it tumbles; `frames`, in a lockstep run, the frames it lands after, fixed as it fell (HOR-7090):
   * its sheet decoding meanwhile changes the picture, never when it can be picked up.
   */
  flippy: { anim: Anim; direction: number; time: number; frames?: number } | null;
  /** A golden boon chest's next spark, in seconds (HOR-8746, pickups.ts sparkBoonChest): looks only. */
  spark?: number;
  /**
   * An XP gem's look (HOR-410): the kill's experience on its difficulty before the hero's own brake on it, D2's
   * level-difference penalty (experience.ts killExperience), as ExpRatio past level 70 is only taken as she picks it up.
   * So a Nightmare or Hell kill looks its worth to a hero far above it, though it gives her less (`value`). The value's
   * where it's missing.
   */
  worth?: number;
  /** Gear on the floor, with its D2-style name label. */
  item: Item | null;
  label: WorldLabel | null;
  /** Where its label's bottom sits over it alone; the floor's labels stack from there (floorLabels.ts, HOR-236). */
  labelY: number;
  /** Gear the hero dropped (HOR-213), not picked up again until she has walked away from it (dropGuard.ts). */
  dropped: boolean;
  /**
   * What the LOOT FILTER does with it (HOR-1641, World.loot): set as it lands and when the filter changes; unset for
   * gear the hero dropped, and with no filter, which is picked up. HIDE leaves it on the floor, its name never shown;
   * HIDE AND SELL ('hidesell', HOR-6683) doesn't draw it, and sells it when walked onto or clicked, never to a cell.
   */
  loot?: LootAction;
  /** A unique or a set item the stash's Uniques tab lacks (HOR-3143, World.lacks): its name on the floor is marked. */
  missing?: boolean;
  /** A LOOT FILTER line at KEEP names it (HOR-6408, World.keeps): the automap marks it (automap.ts keptItem). */
  keep?: boolean;
  /**
   * Gear the hero dropped (HOR-213), for good: unlike `dropped`, which a walk away clears, this stays, so the floor's
   * caps (pickups.ts FLOOR_CAPS) never take it away. The act's end and Baal's leave it on the floor as they leave all
   * gear (HOR-914, HOR-1238). Walking back onto it still picks it up.
   */
  discarded: boolean;
  /**
   * Gear with no room she was told about while on it (HOR-998): not again until she steps off it (dropGuard.ts
   * STEP_OFF) and back on.
   */
  told?: boolean;
  /** A key, organ or essence the act's end has pulled to the hero (HOR-6887, pickups.ts pullActFloor): once, never again. */
  pulled?: boolean;
  /**
   * Gear or a chest the act's end is bringing to the pile round the hero (HOR-8004, pickups.ts pullEndPile): where it
   * lands, and whether its name showed as it took off. Nothing picks it up or opens it till it lands.
   */
  flight?: { x: number; y: number; named: boolean };
  /** The light it casts on the floor (lighting.ts): a chest's, objects.txt's (HOR-388). */
  light?: MissileLight | null;
}

export interface SkillState {
  id: SkillId;
  level: number;
  cooldown: number;
  /**
   * Levels a respec brought in that D2's required level doesn't allow yet (HOR-154): they come in as the character
   * levels (settleBanked).
   */
  banked?: number;
  /**
   * Rested by the player (HOR-373): right-click or long-press on its slot. It keeps its level, slot and synergies and
   * just doesn't cast until it's taken up again.
   */
  rested?: boolean;
}

export type WorldEvent =
  | { type: 'chest'; actBoss: boolean }
  /** The Siege's golden boon chest walked onto (HOR-8746, pickups.ts BOON_CHEST). */
  | { type: 'boonChest' }
  | { type: 'banner'; text: string; overhead?: boolean; key?: string }
  // `shown`: its card already up behind the act's loading (Game.ts update's hold), its hero's line still to come.
  | { type: 'act'; index: number; farm?: boolean; back?: boolean; shown?: boolean }
  | { type: 'actCleared'; timeUp?: boolean }
  // The Diablo Clone (HOR-406, clone.ts) came into the tier, or fell where he stood: Game.ts spends his Stone of Jordan
  // and lays Annihilus.
  | { type: 'cloneCame' }
  | { type: 'cloneSlain'; x: number; y: number }
  // One of Uber Tristram's Prime Evils fell (HOR-6185, uberTristram.ts): with the last, Game.ts clears the tier there.
  | { type: 'primeSlain'; x: number; y: number };

export interface World {
  /**
   * A Terror tier's ninth wave has all come in and its boss waits on what's left (HOR-3529): a monster comes back just
   * out of view once field.ts GATHER view radii off, not LEFT_BEHIND, so the last few come to her, not she to them.
   */
  gather?: boolean;
  /**
   * A tier's last wave is under way, not yet done (HOR-9420, stage.ts followWaves): the steering effects (fear, blindness,
   * confusion) leave its champions and uniques walking up to the hero (field.ts lastWaveElite).
   */
  lastWave?: boolean;
  /**
   * Every item's name showing on the floor, the magic ones however far (HOR-726): Alt or the pad's SHOW ITEMS held, or
   * Options' SHOW ITEMS on (showItems.ts). Unset: magic items are named only near the hero.
   */
  showItems?: boolean;
  /**
   * The run's treasure thief (HOR-2552, thief.ts): the act and second he comes at, rolled as the run first plays
   * (Game.ts), or unset in a run without one. The Director has his art in ahead of him (stage.ts requestAssets).
   */
  thief?: ThiefRoll;
  /**
   * The run's Krampus (HOR-9088, krampus.ts): the act and second he comes at, rolled as a Christmas run first plays
   * (Game.ts), or unset in any other. The Director has his art in ahead of him (stage.ts requestAssets).
   */
  krampus?: ThiefRoll;
  /** Whether its drops take Krampus's gifts (HOR-9089, HOR-9455, christmas.ts hornsDropRun; items.ts DropOptions.horns). */
  hornsDrop?: true;
  /** Krampus felled with his loot (combat.ts kill): Game takes his present into the save. */
  krampusFell?: (e: Enemy) => void;
  /**
   * The Diablo Clone a Stone of Jordan called (HOR-406, clone.ts): in a Terror tier of a hero he waits on, the Stone's id,
   * and `met` once he has come in the first super unique's place (stage.ts). Set as the tier begins (Game.ts enterTier).
   */
  clone?: { soj: string; met?: true };
  /**
   * Uber Tristram (HOR-6185, uberTristram.ts): where its three come, its map's gibbet (Game.ts lays it), and the three
   * once they have.
   */
  finaleAt?: { x: number; y: number };
  primes?: Enemy[];
  /** Tools of the Trade's run (HOR-8111, craftRun.ts): its craft, its waves' count, its handicaps and its final fight. */
  craft?: CraftWorld;
  /**
   * The run's seed for the Shattered Light (HOR-3194, shards.ts shardPlan): where and when each act's Worldstone Shard
   * lies, rolled as the run starts (Game.ts newWorld) and kept by its saved run (RunCounters.light).
   */
  light?: number;
  /**
   * What drops on the floor, logged while the harness reads it (tools/harness/driver.ts, HOR-866): unset in play. Its
   * level, D2 item level (its roll's, where it has one) and sell price measure the gold drops are worth (HOR-3051).
   */
  dropLog?: { rarity: string; name: string; source?: string; level: number; ilvl?: number; price: number; count?: number }[];
  /**
   * (x, y), or the nearest spot `room` clear of the scenery's blocking props (scenery.ts openSpot, HOR-733): drops land
   * where the hero can walk. With `reach` (the hero), it's also a spot that body can walk to from where it stands
   * (scenery.ts reachableSpot, HOR-858): not a pocket ringed by rocks. Absent where nothing blocks (tests, tools).
   */
  clearOfProps?: (x: number, y: number, room?: number, reach?: { x: number; y: number; radius: number }) => { x: number; y: number };
  /**
   * Which way monster `e` walks to `to` round the scenery's blocking props in its way, a unit step (scenery.ts
   * aroundProps, HOR-8154). Absent where nothing blocks (tests, tools).
   */
  aroundProps?: (e: Enemy, to: { x: number; y: number }) => { x: number; y: number };
  /** Normal, Nightmare or Hell, for the whole run (difficulty.ts). */
  difficulty: Difficulty;
  /**
   * The element of the damage being dealt right now: a skill's while it casts (skills.ts), and its projectiles',
   * rings', fires' and timers' when they hit. Null where the game doesn't know it (auras, summons): monsters' immunities
   * (combat.ts) only stop damage of a known element.
   */
  element: Element | null;
  /**
   * What's dealing the damage right now, for the damage meter and the balance probe (damageMeter.ts, balanceProbe.ts):
   * the skill casting (its id), carried with `element` into what it leaves flying, burning or scheduled; a summon's
   * group, gear's skill. Unset elsewhere.
   */
  source?: string | null;
  /**
   * Whether an ally of hers is dealing the damage right now, not the hero (HOR-1196): a summon (skeletons, mages,
   * golems, revives, the Druid's, a converted monster), a Valkyrie, a Hydra, an Assassin's trap. Carried with `source`
   * into what it leaves flying, burning or scheduled. A kill it lands is no kill of hers: as in D2, her gear's kill
   * events (Slain Monsters Rest in Peace, Life and Mana after each Kill, skill on kill) fire only on her own.
   */
  ally?: boolean;
  /** Damage by source this run (damageMeter.ts, HOR-2583): begun with the first hit. */
  meter?: DamageMeter;
  /** The elements and lowerings her side has dealt this run (combat.ts noteDealt, HOR-3409): begun with the first hit. */
  dealt?: Dealt;
  /**
   * Who is acting in the hero's place right now (HOR-1680, merc.ts actAs): a mercenary while he casts, world.player
   * standing for him. What he leaves flying, burning or scheduled carries him (its `caster`), so its hits are his. Unset
   * while the hero acts.
   */
  acting?: Player;
  /**
   * The run's mercenary as monsters see him (HOR-1680, merc.ts): his body, which a monster nearer to him than to the hero
   * goes for (enemies.ts) and whose missiles meet (monsterMissiles.ts), while he stands. Unset with none.
   */
  merc?: MercBody | null;
  /**
   * The share of a hit what's dealing it now keeps (skillMods.ts): a Split's or a Ricochet's projectile, and what its hit
   * sets off, deals that share. Unset is whole.
   */
  share?: number;
  /**
   * The +% a summon's blow landing now takes on its physical hits alone (minions.ts wolverineBlow, HOR-6161): her gear's Heart
   * of Wolverine. Unset is none.
   */
  summonPhysical?: number;
  /**
   * Magic Find a shrine's buff adds to every roll of the run's drops while it lasts (HOR-7050: a level 99 hero's
   * Experience Shrine), read by dropFind.ts, never on Player.magicFind, which the leaderboard reads as her ranks' and
   * gear's alone. Unset is none.
   */
  shrineMagicFind?: number;
  /** The damage multiplier the skill casting right now gets from its synergies (skills.ts, HOR-121); 1 or unset otherwise. */
  synergy?: number;
  /**
   * D2's recipe (HOR-6337, weaponRecipe.ts): the casting skill's physical synergies at D2's value, as a share of the
   * weapon hit's percentage sum (0.5 is +50%), and the levels gear's +skills add to it. Unset between casts.
   */
  weaponSynergy?: number;
  skillBonus?: number;
  /** Its synergies that raise one part alone, by the part's element, at D2's value (Vengeance's resist auras, HOR-1041). */
  weaponSynergyParts?: Partial<Record<Element, number>>;
  /**
   * What the casting skill's synergies of one part add on top of `synergy`, by the part's element (HOR-1041, Synergy.part:
   * Vengeance's fire, cold and lightning). Unset for a skill without them, and between casts.
   */
  synergyParts?: Partial<Record<Element, number>>;
  /**
   * What gear's +skills multiply the casting skill's parts that aren't its weapon's by, past `synergy`'s growth, by the
   * part's element (HOR-5256, SkillDef.partColumns). Unset for a skill without them, and between casts.
   */
  partGrowth?: Partial<Record<Element, number>>;
  /** A gear proc's or charge's own D2 level while it casts (gearSkills.ts cast), for a skill that reads it; unset otherwise. */
  castD2?: number;
  /**
   * The monster a gear proc rolled on while it casts (gearSkills.ts castProc, HOR-5884): the one struck on striking, or
   * the one that struck her when struck (HOR-6139), as D2 casts an item's skill on its target. Unset otherwise, and for
   * a proc with none (on a kill, a blow with no monster named).
   */
  procTarget?: Enemy;
  /**
   * The skills the build holds, with their recharge, as updateSkills last cast them: for a kit that reads the others
   * (the Druid's forms' bonuses by the form skills he holds, HOR-3151; his pack's chain). Unset before the first cast.
   */
  held?: readonly SkillState[];
  /**
   * The passives the build holds, at their learned levels, as updateSkills last cast: with `held`, the hard points her
   * own class's "+N to <skill>" line counts its damage synergies from (gearSkills.ts lineSynergies, HOR-9242). Unset
   * before the first cast.
   */
  heldPassives?: Readonly<Partial<Record<PassiveId, number>>>;
  /**
   * The skills the hero's gear casts that never run out, at their level here (gearSkills.ts updateGearSkills): another
   * class's oskill, her own class's that she doesn't hold (HOR-4537). A form among them holds as one she holds does
   * (classes/druid.ts, HOR-4538). Unset with none. `d2` is the D2 level it casts at, a charge's own or the line's: a
   * spirit the gear raised counts at it while the gear is worn (classes/druid.ts keepGearSpirits, HOR-5811).
   */
  gearHeld?: readonly { id: SkillId; level: number; d2?: number }[];
  time: number;
  kills: number;
  /**
   * The world time `kills` count from (HOR-4168): a run from a kept hero (a tier's, a waypoint's, a saved hero's) starts
   * them at 0 on her clock, and a resumed run's go on from where its own began. Unset: 0, a fresh run's start.
   */
  killsFrom?: number;
  /**
   * A Terror tier run's id on the leaderboard (HOR-5971), from the tier's start: its checkpoints and its clear carry it
   * (Game.ts tierRunId). A saved run keeps it; a new tier makes its own.
   */
  runId?: string;
  /** Gold picked up this run; banked when the run ends. */
  gold: number;
  player: Player;
  enemies: Enemy[];
  projectiles: Projectile[];
  rings: Ring[];
  zones: Zone[];
  flashes: Flash[];
  missiles: Missile[];
  corpses: Corpse[];
  /** Monster missiles in flight. */
  hostiles: HostileMissile[];
  /** Dead a Fallen Shaman can still raise. */
  remains: Remains[];
  afflictions: Afflictions;
  timers: Timer[];
  pickups: Pickup[];
  /**
   * Boxes fixed on the floor that the gear's names stack clear of (pickups.ts blockLabels, HOR-8682): the end's portals'
   * labels, which the end's pile ran into ("Town PortFine Shard of Performance"), and their gates (HOR-8967), where a
   * name took the click meant for the portal. Their boxes as floorLabels.ts takes them.
   */
  labelBlocks?: { x: number; bottom: number; width: number; height: number }[];
  /** D2's potion belt (belt.ts): spare potions picked up at full life. Null without D2's control panel to show it. */
  belt: Belt | null;
  /** XP gems on the floor, capped at MAX_GEMS. */
  gemCount: number;
  /** 0-based act index (Act I = 0) and when it started. */
  act: number;
  actStart: number;
  /**
   * In the Secret Cow Level (HOR-215, HOR-375, acts/cows.ts), through the cow portal in Act I: `act` stays Act I's, and
   * `actStart` is when the farm began. Unset elsewhere.
   */
  farm?: boolean;
  /**
   * The side area is Tristram (HOR-1634, acts/tristram.ts), through the red portal the Cairn Stones open, on the farm's
   * machinery: `farm` is set too, and everything a side area does (Act I's clock still, the way back) is the farm's.
   */
  tristram?: true;
  /**
   * In Tristram laid as D2's own map (HOR-2032, tristramMap.ts): what stands in the way there and the way round it. The
   * hero and the monsters walk its streets, monsters come in at its edges and doorways (enemies.ts offscreenPoint), and
   * drops land where she can walk. Unset elsewhere, and in a Tristram an older extraction lays on the Blood Moor's grass.
   */
  walls?: MapWalls;
  /** In the farm, its monster level (acts/cows.ts farmLevel): the herd spawns at it (enemies.ts). */
  farmLevel?: FarmLevel;
  /** In the farm, the Cow King once he's out (stage.ts): his death clears it. */
  cowKing?: Enemy | null;
  /** How many times the run has gone on past Baal into the next difficulty (HOR-375); unset, none. */
  pastBaal?: number;
  /**
   * A Terror tier run (HOR-558, terror.ts): one act of Hell with every area at monster level 85 + the tier. Unset in any
   * other run.
   */
  terror?: TierRun;
  /**
   * A run of The Siege (HOR-8155, siege/siege.ts): its clock, jumps and depth. `terror` stands at the tier its clock has
   * reached, moved on as it climbs (Game.updateSiege), so what comes in comes at it. Unset in any other run.
   */
  siege?: SiegeRun;
  /**
   * The training ground (HOR-3185, trainingGround.ts): its dummies in place of the act's field, `terror` set to the
   * hero's open tier for their stats. Unset in any other run.
   */
  training?: Training;
  /**
   * Lam Esen's Tomes the hero has reached on her save (meta.ts tomesReached, HOR-2988): a chest's and a level-up's stat
   * points stop at D2's for the furthest difficulty she has opened, not only the run's (upgrades.ts statPointsRoom).
   * Unset, the run's own.
   */
  tomesReached?: number;
  /** The hero's level the last chest's "at the cap" line was said at this run (upgrades.ts openChest): once a level. */
  chestCapTold?: number;
  /** D2's item level of drops where the area sets its own (the farm's levels.txt MonLvlEx); unset, the run's minute's. */
  itemLevel?: number;
  /** Cain's quests (HOR-1633, quests.ts): the run's events go to them. Unset outside a run (the camp). */
  quests?: QuestRun;
  /** The run's Horadric Codex (HOR-2581, codexDrop.ts): its bad luck, and whether it has dropped. Unset outside a run. */
  codex?: CodexRun;
  /** The latest super unique, for the boss bar. */
  boss: Enemy | null;
  actBoss: Enemy | null;
  /** Things the game shell reacts to (banners, chests); drained every frame. */
  events: WorldEvent[];
  /** Moves picked-up gear into the saved inventory; false when it's full. */
  carry: (item: Item) => boolean;
  /**
   * The LOOT FILTER (HOR-1641, lootFilter.ts): what the save's filter does with gear on the floor, picked up, hidden or
   * sold. Asked only of gear the hero didn't drop herself, as it lands and again when the filter changes (pickups.ts
   * refilterFloor). Unset (tests), everything is picked up.
   */
  loot?: (item: Item) => LootAction;
  /**
   * Whether the stash's Uniques tab lacks `item`, a unique or a set item whose place is empty (HOR-3143, uniquesTab.ts
   * lacks): its name on the floor is marked. Asked as it lands and again as the tab changes (pickups.ts markFloor).
   * Unset (tests), none is marked.
   */
  lacks?: (item: Item) => boolean;
  /**
   * Whether a LOOT FILTER line at KEEP names `item` (HOR-6408, lootFilter.ts filterKeeps): the automap marks it. Asked
   * as it lands and again as the filter changes (pickups.ts refilterFloor). Unset (tests), none is.
   */
  keeps?: (item: Item) => boolean;
  /**
   * Sells gear the filter sells to Charsi as she walks onto it (AUTO SELL's sale, HOR-1265), instead of carrying it.
   * Unset (tests), it's carried.
   */
  sell?: (item: Item) => void;
  /**
   * Says the inventory is full (HOR-998): the banner and the hero's voice; false when it was said too recently to
   * again. Unset (tests), nothing is said.
   */
  tellFull?: () => boolean;
  /**
   * Gear or a chest on the floor the player clicked or tapped (HOR-998, HOR-1070): she walks to it and picks it up, even
   * gear she dropped, or opens it.
   */
  reaching?: Pickup | null;
  grid: SpatialGrid<Enemy>;
  /** World-space container every entity sprite lives in. */
  layer: Container;
  /**
   * The whole stage, the world layer and what's drawn beside it (the units' shadows, the hero's): what the art banks
   * check before they free an animation (textureHolders.ts, HOR-994). Unset (tests), the layer alone.
   */
  stage?: Container;
  /**
   * The floor's names (pickups.ts), over `layer` and moved with it, out of the Cow tier's hue (HOR-968). Unset, they
   * go in `layer`.
   */
  labels?: Container;
  art: Art;
  /** The loaded monster looks, missiles and sounds of the act (monsterBank.ts). */
  monsters: MonsterBank;
  /**
   * Half the visible area, in world units, and where the camera looks when that isn't the hero: the camp's, held inside
   * its map (HOR-1222).
   */
  view: { halfW: number; halfH: number; eye?: { x: number; y: number } };
  /**
   * What the screen shows, for the drawing alone (culling, shadows, the automap, the camera's eye): the simulation reads
   * `view`, the run's, fixed at each act's start (HOR-1650, Game.ts runView), so a phone and a monitor in one party play
   * the same field. Unset (a test's world), the drawing reads `view`.
   */
  screen?: { halfW: number; halfH: number; eye?: { x: number; y: number } };
  /** The mana pool that pays for Faster Cast Rate past base, with ?mana (HOR-570, overdrive.ts); unset without it. */
  mana?: Overdrive;
  /** The run's random numbers (HOR-1647, simRandom.ts): every draw that plays, seeded by the run and each act's start. */
  random: SimRandom;
  /** The run ids of the items that entered the run (HOR-1647, runIds.ts). */
  runIds: RunIds;
  /**
   * The D2 mana Energy Shield spends without ?mana (HOR-2255, classes/sorceress.ts): the blue globe drains and refills
   * with it. Unset until her shield first takes a hit.
   */
  shield?: { mana: number; max: number };
}
