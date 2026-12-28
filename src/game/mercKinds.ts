// The hireling types, one module each (src/game/mercs/), on the engine merc.ts runs for all of them (HOR-1680): what a
// type is (hireling.txt's rows, his body's class and weapon, how he keeps by the hero, his plain attack) and the skills
// of his pool he can cast. A type's module calls defineMerc; mercs/index.ts loads them all. A new type is a new module
// and a line in mercs/index.ts, nothing in merc.ts.
import type { ClassName } from './classes/kit.ts';
import type { SkillId } from './classes/index.ts';
import type { MercType } from './hire.ts';
import type { AnimSet } from './sprites.ts';
import type { Element, Enemy, Player, World } from './types.ts';

/** D2's highest level for a hireling: his is the hero's, never past it. */
export const MAX_MERC_LEVEL = 98;

/** One of a hireling.txt row's Skill1-6: its id here, Chance and ChancePerLvl, Level and LvlPerLvl (in 32nds). */
export interface RowSkill {
  id: string;
  chance: number;
  chancePerLevel: number;
  level: number;
  levelPer32: number;
}

/**
 * A hireling.txt row of version 100: the type at `level`, its stats growing a level past it. Strength, Dexterity and
 * damage grow in eighths of a point, resistances in quarters, as the file has them. Its skills in the file's order:
 * the order D2's AI rolls them in.
 */
export interface Row {
  level: number;
  life: number;
  lifePerLevel: number;
  defense: number;
  defensePerLevel: number;
  strength: number;
  strengthEighths: number;
  dexterity: number;
  dexterityEighths: number;
  damage: [number, number];
  damageEighths: number;
  resist: number;
  resistQuarters: number;
  skills: RowSkill[];
}

type Pair = [number, number];
/** A row's Skill columns: Chance, ChancePerLvl, Level, LvlPerLvl. */
export type SkillColumns = [chance: number, perLevel: number, level: number, levelPer32: number];

/** A Row from hireling.txt's columns, as a type's module lists them: HP, Defense, Str, Dex (each with its /Lvl), Dmg-Min, Dmg-Max and Dmg/Lvl, Resist. */
export function row(level: number, life: Pair, defense: Pair, strength: Pair, dexterity: Pair, damage: [number, number, number], resist: Pair, skills: [id: string, columns: SkillColumns][]): Row {
  return {
    level,
    life: life[0],
    lifePerLevel: life[1],
    defense: defense[0],
    defensePerLevel: defense[1],
    strength: strength[0],
    strengthEighths: strength[1],
    dexterity: dexterity[0],
    dexterityEighths: dexterity[1],
    damage: [damage[0], damage[1]],
    damageEighths: damage[2],
    resist: resist[0],
    resistQuarters: resist[1],
    skills: skills.map(([id, [chance, chancePerLevel, at, levelPer32]]) => ({ id, chance, chancePerLevel, level: at, levelPer32 })),
  };
}

/** What a hireling is at a level, from his row (merc.ts mercStats). */
export interface MercStats {
  level: number;
  /** In D2's points. */
  life: number;
  defense: number;
  strength: number;
  dexterity: number;
  /** His own blow in D2's points, before Strength's or Dexterity's bonus. */
  damage: [number, number];
  /** Every resistance, in percent, before the difficulty's penalty. */
  resist: number;
  /** His row's skills: D2's level, its Chance in percent. */
  skills: { id: string; d2Level: number; chance: number }[];
}

/**
 * Charsi's wares for the mercenary (HOR-2544, meta.ts mercWares), account-wide: +% to his own life, + to each of his
 * four resistances, +% to his own Defense. They go on his row's numbers, before his gear's (merc.ts setMercLevel).
 */
export interface MercWares {
  life: number;
  resist: number;
  defense: number;
}

/** A merc with none of her wares bought. */
export const NO_WARES: MercWares = { life: 0, resist: 0, defense: 0 };

/** His own Defense (his row's) with Charsi's +% to it, in D2's whole points: his body's and his panel's. */
export const wareDefense = (defense: number, wares: MercWares) => Math.floor(defense * (1 + wares.defense / 100));

/** A hireling as his type's skills and attack see him: his type, his body (world.player while he acts), his stats. */
export interface MercCaster {
  type: MercType;
  player: Player;
  stats: MercStats;
  /** His two picks (MercRecord.picks). */
  picks: readonly string[];
}

/** One skill of a type's pool he can cast (design §2), as the classes' own skill from him. */
export interface MercSkill {
  /** Its maximum level here: what his D2 level of it is read against (gearHooks.ts gameLevel). */
  maxLevel: number;
  /**
   * The row skill whose curve and Chance it takes when his rows don't list it (a skill D2R 2.4 added: §2.3, the pool
   * table's "takes the curve of"). Unset: his rows list it.
   */
  curveOf?: string;
  /**
   * A buff he lays on himself or the hero (a warcry, Enchant, an armour): its seconds at his D2 level. D2's AI casts it
   * again once it's run out, as it holds back a pick only while he carries its state (D2MOO AiThink.cpp, the hireling's
   * skill roll). A cast whose state goes on the monsters (the Rogue's Inner Sight) has none: it's rolled on any attack
   * (HOR-8980).
   */
  lasts?: (d2Level: number) => number;
  /** Whether it needs a monster to aim at (an arrow, a bolt), or casts round him (Inner Sight). */
  aimed: boolean;
  /**
   * Always on while he stands, never rolled (D2's merc auras, the Desert Mercenary's): his kind's upkeep bears it, and
   * its `cast` is never called.
   */
  always?: true;
  /**
   * Casts it as him, inside merc.ts actAs (world.player is him, his kills an ally's), at `level` on this game's scale
   * (`d2Level` D2's), at `target` when aimed.
   */
  cast: (world: World, merc: MercCaster, level: number, d2Level: number, target: Enemy | null) => void;
  /** The class skill whose art it draws, lent to the hero's art bank (Game.ts borrowGearArt). */
  art?: [ClassName, SkillId];
  /** missiles.json art it draws outside a class skill's (an overlay on the monsters it holds), lent the same way. */
  missiles?: readonly string[];
  /**
   * What it does as his, where that isn't the hero's skill (HOR-2969: a share of it, on him rather than her, or only
   * near him): his panel's hover shows it in place of hers, at his `level` of it here and his D2 level when known (a
   * leaderboard's record keeps none). Unset: the hero's text.
   */
  describe?: PickWords;
}

/** A pick's own words in his panel (MercSkill describe), at his level of it here and his D2 level when known. */
export type PickWords = (level: number, d2Level?: number) => string;

/** A hireling type: everything merc.ts reads of him. */
export interface MercKind {
  type: MercType;
  /** The class whose skills he casts and whose body his Player is (the Rogue's the Amazon's). */
  cls: ClassName;
  /** His hireling.txt rows (version 100, Normal), lowest level first: D2R 2.4 evened the difficulties' (§3.3). */
  rows: Row[];
  /** monstats DamageRegen: 4096ths of his life he regains a frame at 25 a second. */
  regen: number;
  /** His own damage's knob (§3.2's MERC_POWER, mercs/<type>.ts): what his blows and spells go through (World.synergy), and his panel's Damage (merc.ts mercBlow). */
  power: number;
  /** His monsounds.txt row: the audio key prefix of his hit and death (`act1hire.hit`, hirelingArt.ts). */
  sound: string;
  /** The sound he falls with where his row has no death sound of its own (HOR-9101: the Frozen Horror's hit). Unset: `<sound>.death`. */
  deathSound?: string;
  /** The weapon his blows go by: weapons.txt's StrBonus and DexBonus (a hundredth each), and its item type. */
  weapon: { bonus: { str: number; dex: number }; type: string };
  /** How far behind the hero he keeps (a ranged one), in world units; 0 at her side. */
  behind: number;
  /** How far from himself he looks for a monster to attack. */
  range: number;
  /**
   * He fights in melee (the Desert Mercenary, the Barbarian): with his target out of his swing he runs at it, and swings
   * once it's in reach (merc.ts MELEE_REACH). Unset: he attacks from where he stands, as the Rogue shoots.
   */
  melee?: true;
  /**
   * Seconds an attack of his takes, its blow landing halfway (his A1 at D2's rate); or worked out as each swing starts
   * (Frenzy's stacks quickening him).
   */
  attackTime: number | ((merc: MercCaster) => number);
  /**
   * His look when it isn't one of the Hirelings part's (HOR-9101: the Frost Grump, D2's Frozen Horror from the monsters'
   * sheets): his idle, run, attack, cast and death, or null without it (he stays a placeholder). Unset: hirelings.json's.
   */
  ownLook?: () => Promise<AnimSet | null>;
  /** How his art draws (HOR-9101): its scale, 1 the hero's, and a tint multiplied over it, white for none. Unset: 1 and white. */
  drawn?: { scale: number; tint: number };
  /** Which of his type's looks he wears with `picks` (hirelingArt.ts types[type].looks: the Barbarian's two swords with Frenzy); the first by default. */
  look?: (picks: readonly string[]) => number;
  /** What his picks do to his body as his level is set (a passive pick: Iron Skin's Damage Reduced), after his row's. */
  body?: (player: Player, stats: MercStats, picks: readonly string[]) => void;
  /**
   * What his kind and picks add to his resistances, after his row's (the Frost Grump's own cold and Cyclone Armor's
   * winds, HOR-9101), with `allSkills` his gear's +to All Skills: his body's and his panel's.
   */
  resist?: (stats: MercStats, picks: readonly string[], allSkills: number) => Partial<Record<Element, number>>;
  /**
   * How `action` (a pick, or 'attack') plays, worked out once it's chosen (HOR-1684: the Iron Wolf's spells in his SC at
   * his Faster Cast Rate, his sword in his A1). Unset: attackTime, in A1.
   */
  swing?: (merc: MercCaster, action: string) => { time: number; mode: 'A1' | 'SC' };
  /**
   * How near, past his body and its, his target must be for `action` to start; farther, he walks up to it holding the
   * action (HOR-1684: the Iron Wolf's sword, Inferno's and Static Field's reach). Unset: from where he stands.
   */
  reach?: (merc: MercCaster, action: string) => number;
  /** His plain attack on `target`, as him inside actAs: his own damage (merc.ts ownBlow) through his weapon. */
  attack: (world: World, merc: MercCaster, target: Enemy) => void;
  /** The skills of his pool he can cast, by id. A pick not here (its type's ticket not built yet) is passed by. */
  skills: Partial<Record<string, MercSkill>>;
  /** His panel's words for a pick that's no cast of his (the Barbarian's Iron Skin, his body's), as MercSkill describe. */
  notes?: Partial<Record<string, PickWords>>;
  /**
   * Every frame of the run, after his own: waiting to join, standing, fallen (`standing` false then, from the frame he
   * falls). Outside actAs, world.player is the hero, so an aura he bears goes on her side (classes/paladin.ts
   * addAuraSource, keyed by world.player).
   */
  upkeep?: (world: World, merc: MercCaster, standing: boolean, dt: number) => void;
  /**
   * The aura his hire bears while he stands (the Desert Mercenary's pick), at his level: what his upkeep puts on the
   * field, for the character screen between runs to read her by (merc.ts standingAuras, HOR-8288). Unset: none.
   */
  aura?: (merc: Pick<MercCaster, 'picks' | 'stats'> & { player?: Pick<MercCaster['player'], 'allSkills'> }) => { id: string; level: number } | null;
}

const kinds: Partial<Record<MercType, MercKind>> = {};

/** A type's module registers itself (mercs/index.ts loads them all). */
export function defineMerc(kind: MercKind) {
  kinds[kind.type] = kind;
}

/** `type`'s kind, or null for one not built yet. */
export const kindOf = (type: MercType): MercKind | null => kinds[type] ?? null;

