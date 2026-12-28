// What a class module defines (ClassDef), plus the small helpers every kit's skills share.
// See classes/sorceress.ts for a full example and docs/reference/adding-a-class.md for the steps.
import type { Rule } from '../audio.ts';
import { enemiesWithin, nearestEnemies, shrugsOff, type Caster } from '../combat.ts';
import { d2Level } from '../gearHooks.ts';
import type { Element, Enemy, Player, World } from '../types.ts';
import { scaleOfEvolution } from './scaleHook.ts';
import type { SkillPage } from './trees.ts';
import { SimMath } from '../simMath.ts';

/** The seven D2 classes by plrtype.txt name, lowercased (the classes.json units). */
export type ClassName = 'amazon' | 'assassin' | 'necromancer' | 'barbarian' | 'paladin' | 'sorceress' | 'druid' | 'warlock';

/** Passives every class can take (upgrades.ts); each class adds its own (the Sorceress's masteries) in ClassDef.passives. */
export const SHARED_PASSIVE_IDS = ['vitality', 'fcr', 'frw', 'replenish', 'telekinesis'] as const;
export type SharedPassiveId = (typeof SHARED_PASSIVE_IDS)[number];

/**
 * D2 player animation modes (plrmode.txt), as classes.json keys them: NU idle, RN run, SC cast, A1 attack, TH throw, KK kick, S1–S4 special...
 * A mode can also name another of the class's loadouts, `${weaponClass}-${mode}`: '1HT-TH' is the Amazon throwing a javelin while she holds a bow.
 */
export type PlayerMode = D2Mode | `${string}-${D2Mode}`;
type D2Mode =
  | 'NU'
  | 'WL'
  | 'RN'
  | 'GH'
  | 'TN'
  | 'TW'
  | 'A1'
  | 'A2'
  | 'BL'
  | 'SC'
  | 'TH'
  | 'KK'
  | 'S1'
  | 'S2'
  | 'S3'
  | 'S4'
  | 'DT'
  | 'DD';

export interface SkillDef<S extends string = string, P extends string = string> {
  name: string;
  /** Its damage type: picks the mastery that scales it (and old +Fire/Cold/Lightning Skills gear). */
  element: Element;
  /**
   * The class's D2 skill tree it belongs to (skilldesc.txt SkillPage; 1 is the skill panel's bottom tab): +tree skills
   * on gear raise it, and an evolution D2 doesn't have takes a free slot on that tree's page.
   */
  tree: SkillPage;
  maxLevel: number;
  /**
   * Base skills: with this skill maxed and the passive owned, a chest turns it into `into`. Once it has, the base comes
   * back to the level-up cards as a new skill at level 1, in a slot of its own (HOR-1073), as a D2 character keeps
   * every skill he learns. It never evolves while the build holds `into`; once that has evolved on (Fire Ball into
   * Meteor), it evolves into it again (HOR-1448). `keeps`: its evolution carries what it does (the pack it raised, its
   * boon, armor or curse, the form he takes), which D2 lets him have one of at a time, so the base never comes back.
   */
  evolution?: { passive: NoInfer<P> | SharedPassiveId; into: NoInfer<S>; keeps?: true };
  /** Evolutions: never offered on level-up, only reached through a chest. */
  evolved?: boolean;
  /**
   * D2's synergies (HOR-121): the skills and passives whose levels raise its damage, from skills.txt's EDmgSymPerCalc
   * with D2's own per-level percentages (its par8, or par7 where the formula says); a physical skill's sit in its
   * DmgSymPerCalc or its damage calc, as skilldesc's "Receives Bonuses From" lists them (HOR-133). skills.ts applies
   * them, scaled by SYNERGY_SCALE; an evolution also keeps its base's (synergiesOf).
   */
  synergies?: Synergy<NoInfer<S>, NoInfer<P>>[];
  /**
   * Its own synergies count their sources as D2's hard points (HOR-392): each level of a skill here is its share of
   * D2's 20 (gearHooks.ts d2Level), so a maxed skill and an evolution's one level are 20 points each, at D2's
   * percentage a point times SYNERGY_SCALE. Every other skill counts a level here as one of D2's, which leaves an
   * evolution among its sources at a twentieth of what D2 gives for it. For the top of a D2 tree whose sources are the
   * skills it evolved from (Meteor, Blizzard): see skills.ts listSynergies. A class's passive among the sources counts
   * its 5 levels as D2's 20 points for every skill (HOR-1155), as its aura or mastery does.
   */
  d2Synergies?: boolean;
  /**
   * The D2 damage columns (d2Damage.ts) of its parts that aren't its weapon's, by element (HOR-5256): the Assassin's
   * charge-ups' releases, skill damage in D2 (skills.txt EMin/EMax, Phoenix Strike's missiles.txt royalstrike*) where
   * the claw blow letting them go is the weapon's. Gear's +skills grow each by D2's own curve at the caster's rate, as
   * her traps (skills.ts partGrowthOf), and the blow by its own.
   */
  partColumns?: Partial<Record<Element, string>>;
  /**
   * A weapon skill under D2's recipe (HOR-6337, weaponRecipe.ts): its hit's level curve before the recipe, which gear's
   * +skills still grow its parts outside the recipe by (skills.ts softScale and evolvedScale: Herald of Zakarum's burst,
   * Shock Wave's stomp, a javelin's poison), as the owner's decision 5 keeps a +skill's worth as it was. The recipe's
   * hit takes +skills its own way (weaponRecipe.ts d2SkillLevel) and never reads it.
   */
  growth?: (level: number) => number;
  /**
   * How readily level-ups offer it, against 1 for every other skill and passive (HOR-114). Below 1 for skills that
   * deal no damage of their own, such as the Necromancer's curses, so a build that takes whatever comes still kills.
   */
  offerWeight?: number;
  /**
   * Offered as a new card only once the build holds one of these skills, or one they evolve into (HOR-4429): the
   * Warlock's demon and weapon-blow skills, so a pick never waits on what the build lacks. None: always offered.
   */
  needs?: readonly string[];
  /** The animation the hero plays as it fires (skills.txt `anim`); defaults to the class's cast mode. */
  mode?: PlayerMode;
  /**
   * skills.txt castoverlay: the overlay.txt glow D2 plays on the hero as the cast animation starts (the Sorceress's
   * fire_cast_1, ice_cast_3...). Its art loads with the skill (skillArt.ts).
   */
  castOverlay?: string;
  /** Audio key prefix of its D2 sounds (skillCast); defaults to the skill's id, the camelCased skills.txt name. */
  sound?: string;
  /** Seconds between casts at `level`, before Faster Cast Rate. */
  cooldown: (level: number) => number;
  /**
   * What the skill does at `level`; shown on level-up cards. `card`, the level without gear's +skills, is what a skill
   * that deals damage counts its projectiles, recharges, lengths and reach by, as it casts at it (HOR-901, HOR-1099):
   * gear's +skills raise only its damage, which reads `level`.
   */
  describe: (level: number, card?: number) => string;
  /** What it does cast from gear by another class's hero, where that differs from `describe` (Teleport, HOR-4539). */
  lentDescribe?: (level: number) => string;
  /**
   * What it does cast from gear by any hero, at the item's D2 level, where that differs from `describe`: D2's skill at
   * that level and nothing more (HOR-5261: Heart of Wolverine with no Oak Sage's life). `level` is this game's level the
   * item casts it at (gearSkills.ts castAt: a proc's or charge's share of 8, a line's D2 levels' share), for a base
   * skill's numbers that its own levels give (HOR-5884: Lightning's bolt, Frost Nova's ring); unset, a line's at `d2Level`.
   */
  gearDescribe?: (d2Level: number, level?: number) => string;
  /**
   * What a "+N to <skill>" line's cast does at this game's `level` (HOR-5884), where the skill's own describe says what
   * an item's cast doesn't carry from its base (Battle Command's Battle Orders, Battle Orders' guard, Chilling Armor's
   * answer to blows); unset, a line reads describe, as the skill learned at that level casts.
   */
  lineDescribe?: (level: number) => string;
  /** What holding it costs, in red under its description on its card and hover (HOR-498; none has one since HOR-3151). */
  caveat?: string;
  /**
   * Returns false when there was nothing worth casting at; the skill retries next frame. `level` is the one it casts at
   * (the card's for a skill that deals damage, HOR-901); `gear`, the level with gear's +skills, is what such a skill's
   * parts that aren't damage and are meant to grow with them read (an evolved armor's miss chance, a vine's meal,
   * HOR-3915), as its hover's `describe(level)` does. `level` when left out.
   */
  cast: (world: World, level: number, gear?: number) => boolean;
  /**
   * What a cast deals at `level` (HOR-222), for the character screen and the skill hovers (skillDamage.ts): a hit as
   * cast() hands it on, read through the same helper cast() uses, so the two can't drift. Left out for a skill that
   * deals no damage of its own (a buff, a curse, Teleport) or whose damage hangs on what it meets (Static Field's share
   * of a monster's life).
   */
  damage?: (hero: Caster, level: number) => SkillDamage;
}

/**
 * One cast's damage as the character screen shows it (HOR-222). Per second is a hit's average times its hits a cast,
 * over the cast's recharge at the hero's Faster Cast Rate, with critical strikes at the hero's chance on hits that roll
 * them; `rate` stands in for hits over the recharge where the hits keep their own time (a turret's spits, a burn's ticks).
 */
export interface SkillDamage {
  /** A hit, after Strength, masteries, synergies and Attack Damage; before critical strikes and the monster's resistances. */
  min: number;
  /** The highest hit, where hits differ; `min` when left out. */
  max?: number;
  /** Hits a cast lands, each on a monster: bolts, sparks, shards, a burn's ticks. 1 when left out. */
  hits?: number;
  /**
   * The hits a cast lands on the monster it's aimed at, for the hover's "N hits a cast", where `hits` counts fewer for
   * its damage a second (HOR-6121: Charged Strike's thrust and its 7 bolts, priced as two hits with the rest `around`).
   * `hits` when left out.
   */
  landed?: number;
  /** What one hit is, for the hover: "a bolt", "a tick of its burn". */
  per?: string;
  /** Whether its hits roll the hero's critical strike (strikes.ts strike() and fire()); plain damage never does. */
  crits?: boolean;
  /**
   * Whether its shots fly on through what they hit with the hero's Pierce chance (strikes.ts fire()), for the character
   * screen (HOR-9416): set on the skills whose options end a shot at its hit (Split, Ricochet), so the sheet weighs
   * what the option gives up against what it adds (skillDamage.ts pieces).
   */
  pierces?: boolean;
  /**
   * The share of its hits a critical strike doubles, where only one of its hits is split (HOR-1524: the Amazon's thrusts'
   * weapon blow, not their bolts or chain). Unset, its skill's own (strikes.ts critPart).
   */
  critPart?: number;
  /** Hits a second, where they don't come with the casts: a hydra's spits, a poison's ticks. */
  rate?: number;
  /** Hits a second at most, however fast it's cast: every hydra standing at once. */
  most?: number;
  /** Its hits come as monsters strike the hero (an armor's), so it has no rate a second. */
  struck?: boolean;
  /**
   * What a cast deals besides its hits, to the monsters around what they strike (HOR-387): a burst's or a cloud's
   * others, forks, the monsters an arrow hunts on into, counted on AROUND of them where it would reach more. A skill
   * with its own `rate` (a poison's seconds) deals it a second instead: the others its ring or cloud keeps poisoned.
   */
  around?: number;
  /**
   * What it keeps dealing a second besides, however often it's cast (HOR-1098): a poison each cast doses monsters with
   * and the next renews before it runs out. A new dose renews the last rather than adding to it (afflictions.ts poison),
   * so a monster kept poisoned takes its damage a second, not a whole dose each cast.
   */
  lasting?: number;
}

/**
 * The monsters a skill's area is counted on besides the one it strikes, for the character screen (HOR-387): about what
 * a burst or a fork catches of a pack. A skill's hits a second are what it does to one monster; this adds the rest.
 */
export const AROUND = 3;

/** One D2 synergy: each hard level of `from` adds `perLevel`% (D2's figure, before SYNERGY_SCALE) to the skill's damage. */
export interface Synergy<S extends string = string, P extends string = string> {
  from: S | P | SharedPassiveId;
  perLevel: number;
  /**
   * The part of the skill it raises, by that part's element, where D2 gives a synergy one part of a skill alone
   * (HOR-1041): Vengeance's calc1-3 (Resist Fire its fire, Resist Cold its cold, Resist Lightning its lightning), Fist
   * of the Heavens' EDmgSymPerCalc (Holy Shock its sky bolt) and missiles.txt's (Holy Bolt its holy bolts). The skill
   * applies it to that part (combat.ts partSynergy). None raises all of it.
   */
  part?: Element;
}

/**
 * What D2's synergy percentages are worth here, one factor for every class. D2's 8-20% a level assume sources that go
 * to 20 hard points: a fully synergised D2 skill gains 300-600%. Here a skill goes to 8 levels, a passive to 5 and an
 * evolution is one, so a level here is about 2.5 of D2's, and matching D2's investment would mean x2.5. But a skill's
 * own 8 levels already multiply what it deals many times over (more bolts, each harder), as D2's 20 do, and the run
 * is balanced on that. Measured on the Sorceress pilot (HOR-121): D2's figures as they are (1) raised her kills 30-45%
 * over main, past every class but the Necromancer; half of them keeps her where she was while a coherent tree still
 * pays: Fire Ball +56% from a maxed Fire Bolt, Ice Bolt up to +144% with Frost Nova, Ice Blast and Blizzard.
 */
export const SYNERGY_SCALE = 0.5;

export interface PassiveDef {
  name: string;
  /**
   * Offered as a new card only once the build holds one of these skills, or one they evolve into (HOR-4429): the
   * Warlock's demon and weapon-blow skills, so a pick never waits on what the build lacks. None: always offered.
   */
  needs?: readonly string[];
  /**
   * The class's D2 skill tree it belongs to (skilldesc.txt SkillPage), as a class's own passive must have: gear's +tree
   * skills raise it (upgrades.ts passiveBonus, HOR-386), and one whose icon isn't one of the class's own D2 skills shows
   * on that page. The shared ones have none: they're no D2 skill of the class's, so +skills don't reach them.
   */
  tree?: SkillPage;
  /**
   * A D2 item, not a skill (the Druid's pelts, Ravenlore and Spirit Keeper): it keeps its tree's slots, but no +skills
   * reach it, as none reach the shared passives (HOR-2253). Gear's +12 had a Spirit Keeper at 17 tripling his spirit's
   * life and damage, where D2's pelt gives what it gives.
   */
  item?: true;
  /**
   * D2's EType (skills.txt) of the skill it is, where it has one: gear's +Fire Skills (and its other elements') raise
   * it as they raise a skill of that element (D2Skills.cpp SKILLS_GetBonusSkillLevel adds STAT_ITEM_ELEMSKILL by EType,
   * passive or not; upgrades.ts passiveBonus, HOR-1062).
   */
  element?: Element;
  maxLevel: number;
  /** What it gives at its first level: a new passive's card, and the skill tree's hover. */
  describe: string;
  /**
   * What it gives at `level` (learned plus gear's +skills), in describe's words: a held passive's hover, and a card for
   * its next level (HOR-1100). Left out where describe says it at every level (an aura that strikes on its own, a guard
   * with no figure). `terror`: Terror's caps play in this run (terrorCaps.ts), so a capped passive says Terror's top
   * (HOR-8195: the Amazon's Dodge read D2's 65% in a Terror run that rolled 82.5%).
   */
  at?: (level: number, terror?: boolean) => string;
  /**
   * A level-up card's line where the card's level alone misleads (HOR-2105): what `to` gives and how much more than
   * `from`, the level held now, both at the hero's level with gear's +skills (upgrades.ts describeChoice). Increased
   * Stamina's share flattens as it climbs, and gear's +skills put him far up it: his card read "+45%" for 58% to 61%.
   * `player` is the hero as she is: a Faster Cast Rate card says what it adds for her, nothing at her cap (HOR-3412).
   */
  card?: (to: number, from: number, player: Player) => string;
  /**
   * D2's passiveitype (skills.txt): the item type of weapon it counts with, its Equiv types too (items.ts isItemType),
   * as the Barbarian's masteries do (HOR-1102). A run's first card offers one for the weapon the class starts with.
   */
  weapon?: string;
  /**
   * Takes the hero's passive from level `from` to level `to`, up or down (HOR-386): what it gives is a function of its
   * level, so the same level always gives the same, however it was reached. Its level is what was learned plus gear's
   * +skills (upgrades.ts syncPassives), which come and go with the gear, past its maxLevel as D2's +skills go.
   */
  apply: (player: Player, to: number, from: number) => void;
  /**
   * For a passive whose effect is a share of another of the hero's stats (Increased Stamina's regeneration, of his life): brings it
   * up to date with that stat at `level`, which gear, level-ups and the rest change under it. syncPassives calls it on
   * every sync, after apply(). `own` is the hero's own level in it, learned plus gear's +skills, where a lift or gear's
   * proc holds `level` above it (upgrades.ts syncPassives); 0 where she hasn't learned it.
   */
  refresh?: (player: Player, level: number, own: number) => void;
  /**
   * What a passive that strikes on its own deals (HOR-222), as a skill's `damage`: an aura pulsing round the hero. Its
   * level is the hero's own (learned, gear's auras and +skills); null while it has none.
   */
  damage?: (hero: Caster) => { level: number; element: Element; damage: SkillDamage } | null;
}

/** The modes of one classes.json loadout the hero plays outside skills. */
export interface ClassModes {
  idle: PlayerMode;
  /** D2 heroes run (RN) in the field; walking (WL) is the town pace. */
  run: PlayerMode;
  /** Played when a skill without its own `mode` fires. */
  cast: PlayerMode;
  death: PlayerMode;
}

/**
 * One playable class: its kit (skills, evolutions, passives) and its look.
 * S and P are its skill and passive ids, inferred from the object keys by defineClass.
 */
export interface ClassDef<S extends string = string, P extends string = string> {
  /** The D2 class it plays: the classes.json unit and audio prefix ('sorceress' → sorceress.hit). */
  id: ClassName;
  name: string;
  /** D2's two-letter class token (plrtype.txt): SO, AM, NE... */
  token: string;
  /** Base skills, offered on level-up, and their evolutions (`evolved: true`). Ids are camelCased skills.txt names. */
  skills: Record<S, SkillDef<S, P>>;
  /** Passives only this class gets, on top of the shared ones (upgrades.ts), each on its D2 tree. */
  passives: Record<P, PassiveDef & { tree: SkillPage }>;
  /** classes.json weapon class of the loadout it's drawn with (STF short staff, 1HS, BOW...); modes fall back to the default loadout, then HTH. */
  weaponClass: string;
  modes: ClassModes;
  /** Seconds the cast animation takes at no Faster Cast Rate (D2's base cast is ~0.5s; quicker reads better while running). */
  castTime: number;
  /** Modes to load beyond `modes` and its skills' own, for animations its passives play (the Amazon's Dodge, S1). */
  extraModes?: PlayerMode[];
  /**
   * Modes to load while it holds a weapon in each hand (HOR-374), for its left hand's blows: the Barbarian's S3 swing and
   * S4 throw, which only D2's dual-wield weapon classes (1SS...) have.
   */
  dualModes?: PlayerMode[];
  /** Missiles to load with the class beyond those its own skills.txt rows reach (another class's, or one no column links). */
  missiles?: string[];
  /** Sound rules for its skills' keys ('fireBolt.travel': { duration: 0.9 }); see audio.ts RULES. */
  soundRules?: Record<string, Partial<Rule>>;
  /** classes.json units its skills summon (skeleton, clayGolem, spiritWolf...): their art loads with the class into Art.summons, their sounds (`skeleton.attack`) too. */
  units?: string[];
  /** Runs every frame of a run, after everything that can kill: the class's own systems (summons, poison, curses). */
  update?: (world: World, dt: number) => void;
  /**
   * What `update` gives the hero on a run's first frame and keeps up after, given now: the Barbarian's Strength from his
   * level, the Necromancer's Iron Maiden and the Druid's Spirit of Barbs hooked in front of a hit. A hero replayed from a
   * saved run (resume.ts restoreRun) has it as she's restored, not a frame later, so she's the run's hero from the start
   * (HOR-385). Calling it again changes nothing.
   */
  setUp?: (world: World) => void;
  /**
   * Takes back what its skills left on another class's hero when the gear that lent them comes off (gearSkills.ts):
   * its `update` no longer runs, so what that keeps up would stay as it was. The Druid's spirit goes, and the life it
   * lent with it (HOR-870).
   */
  putAway?: (world: World) => void;
  /**
   * Takes again at once the life its `update` lends the hero as a share of her own (life.ts lendLife: Battle Orders',
   * a Druid's forms and spirit), as its next frame would (gearSkills.ts keepLifeShares, HOR-6244): those shares alone,
   * nothing else its upkeep keeps, which may never run where it's called (the camp). Calling it again changes nothing.
   */
  keepLife?: (world: World) => void;
  /**
   * What its skills laid that runs on its own clock, kept up every frame once the gear that lent them came off, until
   * it returns false: a lent curse runs out as D2's states do, whatever the caster wears (HOR-1037).
   */
  windDown?: (world: World, dt: number) => boolean;
  /**
   * Missiles (missiles.json names) what its skills left on the field draws now, whatever the build holds: the class art
   * keeps them while it does (art.ts ClassArtBank.collect). The Druid's vines and creepers wear D2's pods (HOR-2988).
   */
  drawing?: (world: World) => string[];
}

/** Checks a class at compile time: every `into` and evolution passive must be one of its own. */
export function defineClass<const S extends string, const P extends string>(def: ClassDef<S, P>): ClassDef<S, P> {
  return def;
}

// ——— Helpers for skills ———

/** How far skills look for something to aim at. */
export const TARGET_RANGE = 450;
/**
 * A volley's marks (HOR-1236): `n` shots at the monsters `found`, going round them again when there are fewer, as
 * D2's Strafe looses the arrows left at the targets it has. A cast here stands for several of D2's at what's in reach,
 * so a lone boss takes every shot of it; the shots past the monsters found went unfired before, and a Fire Ball's three
 * balls or a Bone Spirit's eight came to one on a boss, a third or an eighth of what its card shows.
 */
export function volley<T>(found: T[], n: number): T[] {
  if (!found.length || found.length >= n) return found;
  return Array.from({ length: n }, (_, i) => found[i % found.length]);
}

const LAST = new Set<Enemy>();
/** The toughest of `list`: an act boss, a unique, a champion, then the most life (skill modifiers' boss options, HOR-2581). */
export function toughestOf(list: readonly Enemy[]) {
  const rank = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);
  return list.reduce<Enemy | null>((best, e) => (!best || rank(e) > rank(best) || (rank(e) === rank(best) && e.life > best.life) ? e : best), null);
}

/** How far round a monster the others count as its pack, for a skill that carries the hero to the thickest (HOR-3411). */
export const PACK_RADIUS = 120;
/** The most monsters, nearest first, weighed as where such a skill goes: a packed screen's hundreds cost a frame. */
export const PACK_CANDIDATES = 40;

/**
 * Of `candidates`, the one with the most monsters within `radius` of it, the nearer to `from` among equals (HOR-3411):
 * where a skill that carries the hero to a monster (a charge, a leap, a flight) goes, so she lands in a pack of twenty
 * rather than on a stray one nearer. An elite's pack counts as any other's; a skill that goes for a boss picks him
 * first itself. Only monsters the skill can hurt count (combat.ts shrugsOff, under the cast's element).
 */
export function thickest(world: World, candidates: readonly Enemy[], from: { x: number; y: number } = world.player, radius = PACK_RADIUS): Enemy | null {
  let best: Enemy | null = null;
  let bestCount = -1;
  let bestD2 = 0;
  for (const e of candidates) {
    let count = 0;
    for (const o of enemiesWithin(world, e.x, e.y, radius)) if (!shrugsOff(world, o)) count++;
    const d2 = (e.x - from.x) ** 2 + (e.y - from.y) ** 2;
    if (count > bestCount || (count === bestCount && d2 < bestD2)) {
      best = e;
      bestCount = count;
      bestD2 = d2;
    }
  }
  return best;
}

/** Monsters whose bodies the line from `from` to `to` passes within `width` of. */
export function alongLine(world: World, from: { x: number; y: number }, to: { x: number; y: number }, width: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = SimMath.hypot(dx, dy) || 1;
  return enemiesWithin(world, (from.x + to.x) / 2, (from.y + to.y) / 2, length / 2 + width).filter((e) => {
    const t = Math.max(0, Math.min(1, ((e.x - from.x) * dx + (e.y - from.y) * dy) / (length * length)));
    return SimMath.hypot(e.x - (from.x + dx * t), e.y - (from.y + dy * t)) <= e.radius + width;
  });
}

/**
 * Where a chain of lightning jumps next from `at` (HOR-1240): the nearest monster within `reach` it hasn't struck,
 * else the nearest it has, never the one it's on (`last`). D2's Chain Lightning, Lightning Strike and Phoenix Strike's
 * lightning bounce back and forth between the few monsters there are; ours never went back, so a boss with a couple of
 * his own beside him took one strike of a chain. A monster alone takes the first strike only, as in D2.
 */
export function chainNext(world: World, at: { x: number; y: number }, reach: number, hit: Set<Enemy>, last: Enemy | null): Enemy | undefined {
  const [fresh] = nearestEnemies(world, 1, reach, at, hit);
  if (fresh || !last) return fresh;
  LAST.clear();
  LAST.add(last);
  return nearestEnemies(world, 1, reach, at, LAST)[0];
}

/** A stat growing by `perLevel` from `base` at level 1. */
export const linear = (base: number, perLevel: number) => (l: number) => base + perLevel * (l - 1);
/**
 * skills.txt's dm calc: from `min` toward `max` as the D2 level `d2` rises, 110·d2/(d2 + 6)% of the way, whole. Past
 * D2 level 60 the 110 would carry it over `max`, where gear's +skills reach: it stops at `max` (HOR-745).
 */
export const diminishing = (min: number, max: number, d2: number) => Math.min(max, min + Math.floor(((max - min) * Math.floor((110 * d2) / (d2 + 6))) / 100));
/**
 * A passive's dm curve at its card level `l` (HOR-745): skills.txt's dm `min` → `max` at the D2 level the card's 5 levels
 * stand for (gearHooks.ts d2Level), as a share (0.38 for 38%), 0 unlearned. A passive sets its stat from it at the level
 * it's at, so gear's +skills raise it along D2's curve and never compound.
 */
export const dmShare = (min: number, max: number) => (l: number) => (l > 0 ? diminishing(min, max, d2Level(l, 5)) / 100 : 0);
/** Adds `by` points to her `elements`' resistances (a passive's Resist All, HOR-745): within their caps (combat.ts resisted). */
export function addResist(p: Player, elements: readonly Element[], by: number) {
  const resist = (p.resist ??= {});
  for (const element of elements) resist[element] = (resist[element] ?? 0) + by;
}
/** skills.txt's ln calc: `base` at D2 level 1, `perLevel` more a level past it. */
export const ln = (base: number, perLevel: number, d2: number) => base + perLevel * (d2 - 1);
/**
 * A skill's +% Defense as Damage Reduced's points (HOR-745, HOR-747), as gear's Enhanced Defense is (items.ts
 * enhancedDefenseReduction: 15 × ln(1 + Defense% / 100)): Iron Skin's, Defiance's, Shout's. They go in her one physical
 * pool, which stops at D2's 50% (combat.ts physicalTaken).
 */
export const defenseReduced = (defensePercent: number) => (defensePercent > 0 ? 15 * SimMath.log(1 + defensePercent / 100) : 0);
/** A stat shrinking by `rate` per level from `base` at level 1 (cooldowns). */
export const decay = (base: number, rate: number) => (l: number) => base * SimMath.pow(rate, l - 1);
/**
 * What gear's +skills did to an evolution before HOR-387: +15% a level. It stays the least an evolution grows by
 * (evolvedScale), and what one grows by whose base deals no damage of its own (Battle Orders, the curses).
 */
export const evolvedBoost = linear(1, 0.15);

/**
 * Evolutions have one level; gear's +skills scale what evolution `id` deals at `level` (1 plus them) instead, by its
 * base's own growth past its maximum (HOR-387): its hit at maxLevel + level - 1 over at maxLevel, as gear's +skills grow
 * the base itself (softScale, HOR-901, HOR-1096), at least evolvedBoost. So an evolution grows with +skills as the
 * skill it replaced would have, and never falls behind it.
 */
export function evolvedScale(id: string, level: number) {
  return scaleOfEvolution(id, level);
}

export function angleTo(from: { x: number; y: number }, to: { x: number; y: number }) {
  return SimMath.atan2(to.y - from.y, to.x - from.x);
}

/** Toward the nearest monster in range, else wherever the player last moved. */
export function aimAngle(world: World) {
  const [target] = nearestEnemies(world, 1, TARGET_RANGE);
  const { player } = world;
  return target ? angleTo(player, target) : SimMath.atan2(player.facingY, player.facingX);
}

/** How long the player may let go and still be heading somewhere: a turn, a tap between keys, the end of a mouse walk. */
const STEER_GRACE = 0.3;

/**
 * The way the player is steering the hero, or null once they've stood still a moment. An automatic skill that moves
 * the hero goes this way and never back against it, into the horde she's leaving (HOR-136).
 */
export function heading(player: Player): { x: number; y: number } | null {
  return player.stillFor <= STEER_GRACE ? { x: player.steerX, y: player.steerY } : null;
}

/**
 * The way the player is steering the hero this very frame, or null (HOR-372). A skill that carries her (a leap, a
 * charge, a flight) only sets off along it: in heading()'s grace after a let-go she isn't going anywhere yet.
 */
export function steering(player: Player): { x: number; y: number } | null {
  return player.stillFor === 0 ? { x: player.steerX, y: player.steerY } : null;
}

/**
 * How many times a skill has set each hero somewhere new at once (relocate): Dragon Flight, Teleport. A skill that
 * carries her over several frames (a whirl) lets go of her once it changes, as it does when the player steers, rather
 * than setting her back on its path (HOR-5463). A nudge (scenery pushing her out) is no relocation.
 */
const relocations = new WeakMap<Player, number>();

/** Sets the hero at (x, y) at once, a skill's relocation (relocations). */
export function relocate(player: Player, x: number, y: number) {
  player.x = x;
  player.y = y;
  relocations.set(player, (relocations.get(player) ?? 0) + 1);
}

/** How many relocations the hero has had: a carry compares it with the count it set off with. */
export const relocated = (player: Player) => relocations.get(player) ?? 0;

/** Within 45° of a skill's way, the player's steering goes along with it. */
const STEER_AGREE = Math.SQRT1_2;

/**
 * Whether the player's steering has left a skill that carries the hero along `dir` (HOR-372): steering wins. One set
 * off along her run (`steered`) lets go once she stops or turns more than 45° off it; one she stood for (at the
 * monsters near her) once she steers off its way.
 */
export function steeredOff(player: Player, dir: { x: number; y: number }, steered: boolean) {
  if (player.stillFor > 0) return steered;
  return player.steerX * dir.x + player.steerY * dir.y < STEER_AGREE;
}

/** How far to either side of her run a chest or an item counts as the one she's walking to. */
const PICKUP_LANE = 28;

/**
 * The farthest a skill may carry the hero along `dir`, up to `max` (HOR-372): never past the spot a click is walking
 * her to, nor past a chest or an item lying in her way (gold, gems and potions fly to her as she goes by). Picking
 * things up is the player's to steer for.
 */
export function reachAhead(world: World, dir: { x: number; y: number }, max: number) {
  const { player } = world;
  const along = (p: { x: number; y: number }) => (p.x - player.x) * dir.x + (p.y - player.y) * dir.y;
  let reach = max;
  if (player.goal) reach = Math.min(reach, Math.max(0, along(player.goal)));
  for (const p of world.pickups) {
    if (p.dead || (p.kind !== 'chest' && !p.item)) continue;
    const a = along(p);
    if (a <= 0 || a >= reach) continue;
    if (Math.abs((p.x - player.x) * dir.y - (p.y - player.y) * dir.x) < PICKUP_LANE + player.radius) reach = a;
  }
  return reach;
}

/**
 * Monsters in a lane `width` wide either side of the line from the hero along `dir`, out to `length`, nearest first:
 * what a leap, a charge or a whirl along her run would meet.
 */
export function inPath(world: World, dir: { x: number; y: number }, length: number, width: number): Enemy[] {
  const { player } = world;
  const along = (e: Enemy) => (e.x - player.x) * dir.x + (e.y - player.y) * dir.y;
  return enemiesWithin(world, player.x + (dir.x * length) / 2, player.y + (dir.y * length) / 2, length / 2 + width)
    .filter((e) => {
      const a = along(e);
      const across = Math.abs((e.x - player.x) * dir.y - (e.y - player.y) * dir.x);
      return a > 0 && a < length + e.radius && across < width + e.radius;
    })
    .sort((a, b) => along(a) - along(b));
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** The verb that goes with plural()'s count: `one` for a single one ("1 arrow chills"), else `many` ("3 arrows chill"). */
export function agree(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}

/** "Up to 3 ravens", or just "1 raven" while there's only ever one. */
export function upTo(n: number, word: string) {
  return n === 1 ? plural(n, word) : `Up to ${plural(n, word)}`;
}
