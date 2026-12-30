// What the mercenary's panel reads of him (HOR-1682, docs/design/2026-10-21-mercenaries.md §2, §7.2): his type, name and
// level, D2's rows of stats, his two picks and his slots (D2's four, an amulet and two rings: HOR-8679). His record is the save's (hire.ts MercRecord, Save.mercs);
// mercRows builds his rows from hireling.txt's in hirelings.json.
//
//  - The picks: two from his type's pool (MERC_POOL), at most one aura, each opening at its D2 required level and
//    levelling by hireling.txt's curve (pickD2Level), read onto this game's scale as gear's +skills are (gameLevel).
//    They change freely in the camp and are read-only in a run.
//  - His level is the hero's, at most D2's 98 for a hireling; he joins at his type's hire level (his first row's).
import { REQ_LEVELS } from './classes/reqLevels.ts';
import type { PassiveId, SkillId } from './types.ts';
import { gameLevel } from './gearHooks.ts';
import { lifeShown } from './life.ts';
import type { HirelingRow, HirelingType, HirelingTypeInfo } from './hirelingArt.ts';
import { baseInfo } from './itemStats.ts';
import { resistCap } from './combat.ts';
import { gearTotals, itemKind, levelledTotals, weaponDamage, withUpgrade, type EquipSlot, type Item, type Wearer } from './items.ts';
import { mercActiveAuras, type MercAuraInfo } from './merc.ts';
import { mercActiveGear, mercWearer, type MercSlot } from './mercGear.ts';
import { kindOf, NO_WARES, wareDefense, type MercWares } from './mercKinds.ts';
import { SKILLS } from './skills.ts';
import { PASSIVES } from './upgrades.ts';

/** A skill or a passive: what a pick is. */
export type GameId = SkillId | PassiveId;

/** D2's highest level for a hireling: his is the hero's, never past it. */
export const MAX_MERC_LEVEL = 98;

/**
 * Each type's pool (§2): its skills across every hireling.txt variant and difficulty, and D2R 2.4's additions, in the
 * design's order. Every one is a class's own skill here.
 */
export const MERC_POOL: Record<HirelingType, readonly GameId[]> = {
  rogue: ['innerSight', 'fireArrow', 'coldArrow', 'explodingArrow', 'freezingArrow'],
  desert: ['jab', 'prayer', 'defiance', 'blessedAim', 'thorns', 'holyFreeze', 'might'],
  ironWolf: ['fireBolt', 'fireBall', 'inferno', 'enchant', 'glacialSpike', 'iceBlast', 'frozenArmor', 'chillingArmor', 'chargedBolt', 'lightning', 'staticField'],
  barbarian: ['bash', 'stun', 'battleCry', 'frenzy', 'taunt', 'ironSkin'],
  // The Druid's, cast from the Frost Grump (HOR-9101 §3).
  frostGrump: ['arcticBlast', 'maul', 'shockWave', 'hurricane', 'cycloneArmor', 'heartOfWolverine'],
};

/** A new hire's picks: his type's 1.14 Normal template (§2.2). */
export const MERC_TEMPLATE: Record<HirelingType, readonly [GameId, GameId]> = {
  rogue: ['fireArrow', 'innerSight'],
  desert: ['jab', 'prayer'],
  ironWolf: ['fireBall', 'inferno'],
  barbarian: ['bash', 'stun'],
  frostGrump: ['arcticBlast', 'maul'],
};

/** The auras in the pools, the Desert Mercenary's six: a merc carries one at most, as D2 gives him one. */
export const MERC_AURAS: ReadonlySet<GameId> = new Set(['prayer', 'defiance', 'blessedAim', 'thorns', 'holyFreeze', 'might']);

/**
 * The hireling.txt skill whose curve a pick levels by, where its type's Normal rows don't carry it (D2R 2.4's, or 1.14's
 * Nightmare variants): the pool table's "Fire Ball's", "Stun's". The 1.14 Normal rows carry the rest themselves.
 */
const CURVE_OF: Partial<Record<GameId, GameId>> = {
  explodingArrow: 'fireArrow',
  freezingArrow: 'coldArrow',
  thorns: 'prayer',
  holyFreeze: 'defiance',
  might: 'blessedAim',
  fireBolt: 'fireBall',
  enchant: 'fireBall',
  iceBlast: 'glacialSpike',
  chillingArmor: 'frozenArmor',
  staticField: 'lightning',
  battleCry: 'stun',
  frenzy: 'bash',
  taunt: 'stun',
  ironSkin: 'stun',
};

/** The level a pick opens at: the skill's D2 required level, read against his. */
export function pickOpensAt(id: GameId): number {
  return REQ_LEVELS[id] ?? 1;
}

/** Whether `id` may go in `slot` (0 or 1) of `picks`: one of `type`'s pool, not the other pick, and not a second aura. */
export function canPick(type: HirelingType, picks: readonly GameId[], slot: number, id: GameId): boolean {
  if (!MERC_POOL[type].includes(id)) return false;
  const other = picks[1 - slot];
  if (other === id) return false;
  return !(MERC_AURAS.has(id) && other !== undefined && MERC_AURAS.has(other));
}

/** `picks` with `id` in `slot`, or null where canPick refuses it. */
export function withPick(type: HirelingType, picks: readonly GameId[], slot: number, id: GameId): GameId[] | null {
  if (!canPick(type, picks, slot, id) || (slot !== 0 && slot !== 1)) return null;
  const next = [...picks];
  next[slot] = id;
  return next;
}

/**
 * A stored pair of picks, kept where it makes sense for `type`: two of its pool, different, one aura at most; else
 * his template. A reader that keeps, never refuses (HOR-1338).
 */
export function readPicks(type: HirelingType, raw: unknown): GameId[] {
  if (Array.isArray(raw) && raw.length === 2) {
    const [a, b] = raw as GameId[];
    if (canPick(type, [a, b], 1, b) && MERC_POOL[type].includes(a)) return [a, b];
  }
  return [...MERC_TEMPLATE[type]];
}

/** His Normal rows (one set serves every difficulty, §3.3): the type's first sub-type's, by level. */
export function normalRows(info: HirelingTypeInfo): HirelingRow[] {
  const normal = info.rows.filter((r) => r.difficulty === 1);
  const first = normal[0]?.id;
  return normal.filter((r) => r.id === first).sort((a, b) => a.level - b.level);
}

/** The level he joins a run at: his first Normal row's, D2's hire level (3, 9, 15, 28). */
export function joinsAt(info: HirelingTypeInfo): number {
  return normalRows(info)[0]?.level ?? 1;
}

/** His row at `level`, the last at or below it, and how many levels past it he is. */
function rowAt(rows: HirelingRow[], level: number): { row: HirelingRow; past: number } | null {
  const row = [...rows].reverse().find((r) => r.level <= level) ?? rows[0];
  return row ? { row, past: Math.max(0, level - row.level) } : null;
}

/**
 * A pick's D2 level at his `level` (§2.3): hireling.txt's Level for the skill (or the one whose curve it takes) in the
 * last Normal row at or below him that carries it, plus LvlPerLvl 32nds a level past that row.
 */
export function pickD2Level(info: HirelingTypeInfo, id: GameId, level: number): number {
  const curve = CURVE_OF[id] ?? id;
  const rows = info.rows.filter((r) => r.difficulty === 1 && r.skills.some((s) => s.id === curve)).sort((a, b) => a.level - b.level);
  const at = rowAt(rows, level);
  const skill = at?.row.skills.find((s) => s.id === curve);
  if (!at || !skill) return 1;
  return skill.level + Math.floor((skill.levelThirtySecondsPerLevel * at.past) / 32);
}

/**
 * A pick's level on this game's scale (gearHooks.ts gameLevel): its share of D2's 20 of its own maximum here, past its
 * type's knob for it (`offset`: the Desert Mercenary's AURA_OFFSET, HOR-1686), never under 1 (HOR-3973).
 */
export function pickLevel(info: HirelingTypeInfo, id: GameId, level: number, offset = 0): number {
  const max = (SKILLS as Record<string, { maxLevel: number }>)[id]?.maxLevel ?? (PASSIVES as Record<string, { maxLevel: number }>)[id]?.maxLevel ?? 1;
  return Math.max(1, gameLevel(pickD2Level(info, id, level), max) + offset);
}

/** One of his picks as his panel shows it: its level now (on this game's scale) and the level it opens at. */
export interface MercPick {
  id: GameId;
  level: number;
  opensAt: number;
  /** His own words for it where it isn't the hero's skill (MercSkill describe, HOR-2969); unset, the hero's text. */
  about?: string;
}

/**
 * `id` as `type`'s pick at his `level`, as his panel shows it: its level (with his gear's +to All Skills, `bonus`, once
 * it's open: HOR-2706), the level it opens at and its own words.
 */
export function mercPick(info: HirelingTypeInfo, type: HirelingType, id: GameId, level: number, offset?: number, bonus = 0): MercPick {
  const at = pickLevel(info, id, level, offset) + (level >= pickOpensAt(id) ? bonus : 0);
  const about = pickAbout(type, id, at, pickD2Level(info, id, level));
  return { id, level: at, opensAt: pickOpensAt(id), ...(about && { about }) };
}

/** `type`'s own words for pick `id` at `level` here and D2 level `d2Level` (unknown on a leaderboard's record), where his kind has some. */
export function pickAbout(type: HirelingType, id: GameId, level: number, d2Level?: number): string | undefined {
  const kind = kindOf(type);
  return (kind?.skills[id]?.describe ?? kind?.notes?.[id])?.(level, d2Level);
}

export type Resistances = { fire: number; cold: number; lightning: number; poison: number };

/** D2's rows on his panel, at his level with his working gear in, his resistances after the difficulty's penalty. */
export interface MercStats {
  strength: number;
  dexterity: number;
  /**
   * His blow as it lands here (merc.ts mercBlow, HOR-2224): his row's damage on this game's scale, through his attack
   * power and his type's knob on his stage. Without it (a caller with no body), D2's: his row's and his weapon's dice.
   */
  damage: [number, number];
  defense: number;
  /**
   * His life now and his most, as lifeText prints them: his pool's (merc.ts MercLife, HOR-2125), the one monsters take
   * off him and his portrait reads. In a run his body's; between runs both his most, or none while he's dead.
   */
  life: number;
  lifeMax: number;
  resist: Resistances;
}

/** The mercenary as his panel reads him. */
export interface MercView {
  type: HirelingType;
  /** His type's name: Rogue Scout, Desert Mercenary, Iron Wolf, Barbarian. */
  typeName: string;
  /** His D2 name, from the string tables. */
  name: string;
  /** The hero's, at most MAX_MERC_LEVEL; below `joins` he waits for her. */
  level: number;
  joins: number;
  stats: MercStats;
  /** His Strength and Dexterity at his level before his gear's: what his gear's requirements read against first. */
  base: Wearer;
  picks: MercPick[];
  worn: Partial<Record<MercSlot, Item>>;
  /** His hired aura and every aura his gear grants (HOR-8232). Always set by mercRows; optional for old record views. */
  auras?: MercAuraInfo[];
  dead: boolean;
}

/** A merc's own record as the panel needs it (hire.ts MercRecord's fields, and his worn set). */
export interface MercRecordLike {
  name: number;
  picks: string[];
  dead?: true;
  worn?: Partial<Record<MercSlot, Item>>;
}

/** His gear's resistance and +% to Maximum Resist to each element. */
const RESIST_STAT = { fire: 'fireResist', cold: 'coldResist', lightning: 'lightningResist', poison: 'poisonResist' } as const;
const MAX_RESIST_STAT = { fire: 'maxFireResist', cold: 'maxColdResist', lightning: 'maxLightningResist', poison: 'maxPoisonResist' } as const;

/** An item's D2 defense: a unique's as rolled, else its base's middle, before Enhanced Defense. */
function itemDefense(raw: Item): number {
  // On its upgraded base (HOR-6256), as his combat reads it.
  const item = withUpgrade(raw);
  if (item.defense !== undefined) return item.defense;
  const [min, max] = baseInfo(item.base).defense ?? [0, 0];
  return Math.floor((min + max) / 2);
}

/**
 * His own level, Strength and Dexterity at `level` (the hero's: at least his hire level, at most MAX_MERC_LEVEL), from
 * his last Normal row at or below it and its eighths a level past it: what his gear's requirements are met against (his
 * doll, mercDollOn.ts hirelingDoll, the game's and the online server's alike; HOR-7594) and his panel's base rows.
 */
export function mercBase(info: HirelingTypeInfo, level: number): Wearer {
  const l = Math.max(joinsAt(info), Math.min(MAX_MERC_LEVEL, Math.floor(level)));
  const at = rowAt(normalRows(info), l);
  const r = at?.row;
  const d = at?.past ?? 0;
  const eighths = (base: number, per: number) => base + Math.floor((per * d) / 8);
  return { level: l, strength: r ? eighths(r.str, r.strEighthsPerLevel) : 0, dexterity: r ? eighths(r.dex, r.dexEighthsPerLevel) : 0 };
}

/**
 * The panel's view of `type` from his hireling.txt rows (`info`), his `record`, at the hero's `level`, with the
 * difficulty's `resistPenalty` (0, -40, -100). His working gear (mercActiveGear) adds its Strength, Dexterity,
 * defense, resistances and the weapon's damage. His life is his `pool`'s (merc.ts mercLife), not his row's hp: his body
 * takes hireling.txt's life at LIFE_SCALE and his stage's share of it (merc.ts mercLifeShare), and his gear's +Life at LIFE_SCALE
 * (HOR-2125). His Damage is `blow`'s, his blow as it lands (merc.ts mercBlowOf, HOR-2224), when given. Charsi's
 * `wares` for him (HOR-2544) raise his own Defense and every resistance, as on his body (merc.ts setMercLevel); their
 * life is in `pool`. In a run, what his gear's procs cast on him adds to his resistances while it runs (`cast`:
 * Treachery's Fade, gearSkills.ts mercBodyResist, HOR-4479).
 */
export function mercRows(
  type: HirelingType,
  info: HirelingTypeInfo,
  record: MercRecordLike,
  level: number,
  resistPenalty: number,
  pool: { life: number; maxLife: number },
  offsets: Partial<Record<GameId, number>> = {},
  blow?: [number, number],
  wares: MercWares = NO_WARES,
  cast: Partial<Resistances> = {},
): MercView {
  const joins = joinsAt(info);
  const base = mercBase(info, level);
  const l = base.level;
  const at = rowAt(normalRows(info), l);
  const r = at?.row;
  const d = at?.past ?? 0;
  const eighths = (value: number, per: number) => value + Math.floor((per * d) / 8);
  const worn = record.worn ?? {};
  const active = mercActiveGear(worn as Partial<Record<EquipSlot, Item>>, base);
  const wearer = mercWearer(worn as Partial<Record<EquipSlot, Item>>, base);
  const t = levelledTotals(gearTotals(active), l);
  const weapon = active.weapon;
  const kind = weapon && itemKind(weapon);
  const dealt = weapon ? weaponDamage(weapon) : {};
  const hand = (kind?.bothHands ? dealt.two : dealt.one) ?? dealt.one ?? dealt.two ?? [0, 0];
  // Capped as combat caps his (combat.ts resistCap): 75, raised by his gear's +% to Maximum Resist (HOR-2250). A whole
  // number, rounded down as D2's stats are: Charsi's ranks past the maximum are worth a fraction (HOR-2746).
  const resist = (element: 'fire' | 'cold' | 'lightning' | 'poison') =>
    Math.floor(Math.min(
      resistCap({ maxResist: { [element]: t[MAX_RESIST_STAT[element]] ?? 0 } }, element),
      (r ? r.resist + Math.floor((r.resistQuartersPerLevel * d) / 4) : 0) + wares.resist + (t[RESIST_STAT[element]] ?? 0) + (cast[element] ?? 0) + resistPenalty,
    ));
  const [life, lifeMax] = lifeShown(pool.life, pool.maxLife);
  const picks = readPicks(type, record.picks);
  return {
    type,
    typeName: info.name,
    name: info.names[record.name % Math.max(1, info.names.length)] ?? info.name,
    level: l,
    joins,
    base,
    stats: {
      strength: wearer.strength,
      dexterity: wearer.dexterity,
      damage: blow ?? [eighths(r?.dmgMin ?? 0, r?.dmgEighthsPerLevel ?? 0) + hand[0], eighths(r?.dmgMax ?? 0, r?.dmgEighthsPerLevel ?? 0) + hand[1]],
      defense: (r ? wareDefense(r.defense + r.defensePerLevel * d, wares) : 0) + Object.values(active).reduce((sum, item) => sum + (item.type === 'weapon' ? 0 : itemDefense(item)), 0),
      life,
      lifeMax,
      resist: { fire: resist('fire'), cold: resist('cold'), lightning: resist('lightning'), poison: resist('poison') },
    },
    picks: picks.map((id) => mercPick(info, type, id, l, offsets[id], t.allSkills ?? 0)),
    worn,
    auras: mercActiveAuras(type, l, picks, worn, wares),
    dead: !!record.dead,
  };
}

/** His panel as the HUD draws it (d2hud.ts mercStats): him, the hero's experience, and in the camp the pick chooser. */
export interface MercPanelView {
  merc: MercView;
  /** The hero's level: below his `joins` he waits for her (§4.1). */
  heroLevel: number;
  /** The hero's experience and what her next level asks: his are hers (§4.1). */
  experience: number;
  next: number;
  /** His type's pool, in its order. */
  pool: readonly GameId[];
  /** Whether `id` may go in pick `slot` (canPick). */
  canPick: (slot: number, id: GameId) => boolean;
  /** A pool skill as a pick of his would be now: its level and the level it opens at. */
  levelOf: (id: GameId) => MercPick;
  /** In the camp: puts `id` in pick `slot`. Null in a run, where his picks are read-only. */
  choose: ((slot: number, id: GameId) => void) | null;
  /** A leaderboard run's merc (HOR-2716): his type's D2 portrait (hirelings.json), drawn over his weapon's slot. */
  portrait?: string;
}
