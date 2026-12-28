// A leaderboard run (HOR-2716, docs/design/2026-10-24-leaderboards.md): one clear, a difficulty's Baal or a Terror
// tier's boss, with the hero as she stood. The game makes it (src/game/leaderboard.ts) and the server takes it
// (server/leaderboard.ts); both read it through validateRecord, which holds every field to its type, length and
// allowed values and refuses anything else whole. Pure, no game imports: the server has no D2 files.
//
// Version 2 (storage revised 24 Oct): a worn item is the game's own item data packed (pack.ts), with no English; the
// game and the website draw its box from it. A version 1 record (each item beside its box's English lines) still
// reads: validateRecord packs its items and drops the lines, so every record it returns is version 2.
import { readChaseRecord, type ChaseRecord } from './chase.ts';
import { readClimbRecord, type ClimbRecord, type Why, WHYS } from './climb.ts';
import { CHARSI_FIND_RANKS, MAX_EXTRA_RANKS } from './find.ts';
import { readLifeRecord, TICKET, WHERE, type LifeDeath, type LifeRecord } from './life.ts';
import { cleanName } from './name.ts';
import { packItem, readPacked, type PackedItem } from './pack.ts';
import { readCharsiRanks, type CharsiRanks } from './wares.ts';
import { ATTRS, CHARM_CELLS, CLASSES, DIFFICULTIES, MAX_LEVEL, MAX_SLOTS, MAX_TIER, MERC_PICKS, MERC_TYPES, SLOTS, type LbAttr, type LbClass, type LbDifficulty, type LbMercType, type LbSlot } from './rules.ts';

/**
 * The Pandemonium levels a tier's run can be played in (HOR-6176), the game's acts/pandemonium.ts UBER_LEVELS:
 * Matron's Den, the Forgotten Sands and the Furnace of Pain.
 */
export const UBER_ACTS = ['matron', 'sands', 'furnace'] as const;
/** Uber Tristram's (HOR-6185), as a tier's run's act. */
export const FINALE_ACT_NAME = 'finale';
/** Where a tier's run was: its act, 1-5, the Moo Moo Farm, a Pandemonium level, or Uber Tristram. */
export type TierAct = number | 'cows' | (typeof UBER_ACTS)[number] | typeof FINALE_ACT_NAME;
/**
 * Whether a tier's run was a Pandemonium level or Uber Tristram (HOR-7815): the online boards take neither (the owner,
 * 12 Nov), however the record or the run says it.
 */
export const uberAct = (act: unknown) => act === FINALE_ACT_NAME || (UBER_ACTS as readonly unknown[]).includes(act);

export const RECORD_VERSION = 6;
/**
 * A Hardcore run's record version (HOR-3540): version 6's fields, with `mode: 'hc'` and her life record (life.ts). Only a
 * Hardcore run is sent as it, to Hardcore's boards (POST /hc/runs); version 6 is Softcore's.
 */
export const HC_RECORD = 7;
/**
 * The versions validateRecord reads: 1's items carry their English lines, which it drops. 3 (HOR-1367) brings the
 * hero's Charms window (`hero.charms`) and each skill's and passive's modifier (`mod`, HOR-3048), which a version 1 or 2
 * record can't have. 4 (HOR-3060) brings the hero's climb record (`climb`, climb.ts), which an older one can't have:
 * the service walks it, and takes an older record's tier as runs always were (chains.ts). 5 (HOR-3098) is the Terror
 * waves' build (HOR-3067): the service takes a tier run only from it on (legit.ts WAVES_RECORD). 6 (HOR-3409) is the
 * build with a tier's time limit: the service refuses its tier clears past it (legit.ts TIME_LIMIT_RECORD). 7 (HOR-3540)
 * is a Hardcore run's (HC_RECORD), and only a Hardcore run's.
 */
const VERSIONS = new Set([1, 2, 3, 4, 5, 6, HC_RECORD]);

/** The board a run is ranked on: its difficulty's, or its Terror tier's. */
export type Board = { kind: 'difficulty'; difficulty: LbDifficulty } | { kind: 'tier'; tier: number };

/**
 * What the integrity checks found (integrity.ts): marks on a run that is kept and shown, but can be hidden. Each the
 * game finds as it makes the record, and the server again from the record where the record can tell.
 */
export const FLAGS = ['points', 'attributes', 'level', 'time', 'gear', 'skills', 'merc'] as const;
export type Flag = (typeof FLAGS)[number];

/**
 * What the game knows of where a run came from (HOR-2866): the save came in by SAVES → Import (`imported`, said and
 * kept); and, refused by the service (legit.ts), a save holding numbers no play gives (`edited`), a desktop app whose
 * app.asar isn't its build's (`patched`), a page with a play-changing parameter or a dev build (`debug`).
 */
export const NOTES = ['imported', 'edited', 'patched', 'debug'] as const;
export type Note = (typeof NOTES)[number];

/** A line of an item's box as the game words it (src/game/itemBoxLines.ts): its colour D2's. */
export interface GearLine {
  text: string;
  /** white: the base's own; blue: a property; red: what she can't use; grey: what does nothing here; green and gold a set item's (HOR-174). */
  color: 'white' | 'blue' | 'red' | 'grey' | 'green' | 'gold';
}

/** A worn item: the save's own (items.ts Item) packed (pack.ts), which the game unpacks and reads back with readItem. */
export interface GearRecord {
  slot: LbSlot;
  item: PackedItem;
}

/** A charm in her Charms window (HOR-1367): its cell, column and row of the 8×4 grid (5×4 before HOR-9458), and the item packed. */
export interface CharmRecord {
  at: [x: number, y: number];
  item: PackedItem;
}

export interface SkillRecord {
  id: string;
  name: string;
  level: number;
  /** Its tree, 1-3 (the class's skill pages). */
  tree: number;
  /** The id of the modifier option she had on for it (HOR-3048, skillMods.ts SKILL_MODS), from version 3; none with none on. */
  mod?: string;
}

export interface PassiveRecord {
  id: string;
  name: string;
  level: number;
  /** The Paladin's auras have modifier options too (HOR-3048): the one on, as a skill's. */
  mod?: string;
}

/** Where her attributes came from, as the game counts them (upgrades.ts statPoints, meta.ts applyRunPowerUps). */
export interface PointsRecord {
  /** Five-point cards her history took, by attribute (`attribute:<a>` steps). */
  cards: Record<LbAttr, number>;
  /** Single banked points she spent, by attribute (`point:<a>`). */
  spent: Record<LbAttr, number>;
  /** Banked points not spent yet. */
  unspent: number;
  /** Charsi's attribute ranks, as the points they give (five a rank, a part rank its part). */
  charsi: Record<LbAttr, number>;
  /** Lam Esen's Tomes read (Cain's gifts, outside the build), as points. */
  tomes: number;
}

export interface HeroRecord {
  class: LbClass;
  level: number;
  /** Experience towards the next level. */
  xp: number;
  glow: boolean;
  slots: number;
  skills: SkillRecord[];
  passives: PassiveRecord[];
  /** The +1 picks to each of her three trees. */
  trees: [number, number, number];
  /** Her attributes as allocated in the build (Build.attributes: her points and Charsi's ranks). */
  attributes: Record<LbAttr, number>;
  points: PointsRecord;
  /** The character screen's rows, as it shows them, in English. */
  stats: { label: string; value: string }[];
  /** A few numbers for the statistics. */
  numbers: { life: number; strength: number; dexterity: number; vitality: number; energy: number; fireResist: number; coldResist: number; lightningResist: number; poisonResist: number; magicFind: number };
  gear: GearRecord[];
  /**
   * Her weapon set put away (HOR-5670, weapon swap): the other set's weapon and shield, which count for nothing as the
   * run ends. `gear` is the set she wears. Carried so the service holds its items to their rolls as hers are; a record
   * from before weapon swap, or with set II empty, has none.
   */
  swap?: GearRecord[];
  /** Her Charms window (HOR-1367), what counted for her; records from before charms (version 2 and older) have none. */
  charms?: CharmRecord[];
  /**
   * Charsi's Magic Find and Gold Find ranks (HOR-4797), as the save holds them: records from before have none, and the
   * service then reads them off her character screen (legit.ts ranksProblem).
   */
  findRanks?: FindRanks;
  /**
   * Every one of Charsi's wares she holds a rank of (HOR-5357, wares.ts), as the save holds them: records from before
   * have none, and the service then prices `findRanks` alone (legit.ts ranksProblem).
   */
  charsiRanks?: CharsiRanks;
  /**
   * The save's gold as the record is made (HOR-6054): the bank and, in a run, the run's gold not yet in it (runSave.ts
   * RunGold.carried). Kept with the run for the service's own reading of a save's wealth over time; never shown, and
   * no rule reads it. Records from before have none; a malformed one is left out, never the run refused.
   */
  gold?: number;
}

/**
 * Charsi's ranks of each find ware (Save.ranks and Save.extraRanks, HOR-4797): his ranks to the maximum (at most 10),
 * then those past it (at most 999), e.g. `[10, 40]`.
 */
export interface FindRanks {
  magicFind: [whole: number, extra: number];
  goldFind: [whole: number, extra: number];
}

/** One of his two picks (mercView.ts MercPick): its level on this game's scale, the level it opens at. */
export interface MercPickRecord {
  id: string;
  name: string;
  level: number;
  opensAt: number;
}

/**
 * Her mercenary as he stood when the boss fell (mercView.ts MercView, his panel's): his type, name and level, his
 * picks, his slots' gear (an amulet and two rings since HOR-8679) with the same box lines as hers, his panel's numbers and Charsi's wares for him.
 */
export interface MercRecord {
  type: LbMercType;
  /** His type as the game names it: Rogue Scout, Desert Mercenary, Iron Wolf, Barbarian. */
  typeName: string;
  /** His D2 name. */
  name: string;
  level: number;
  /** Fallen when the boss fell (he's dead until he's resurrected). */
  dead: boolean;
  picks: MercPickRecord[];
  /** His worn items, in his slots (weapon, head, body, shield). */
  gear: GearRecord[];
  /** His panel's rows: with his gear's, his resistances after the difficulty's penalty. */
  stats: {
    strength: number;
    dexterity: number;
    damage: [number, number];
    defense: number;
    life: number;
    lifeMax: number;
    resist: { fire: number; cold: number; lightning: number; poison: number };
  };
  /** Charsi's wares for him (HOR-2544): her ranks in each (ranks past the maximum counted), and what they give (%, +, %). */
  ranks: { life: number; resist: number; defense: number };
  wares: { life: number; resist: number; defense: number };
}

/** A run as the game sends it. */
export interface RunRecord {
  /**
   * RECORD_VERSION from this build, 3 to 5 from the builds before it; validateRecord gives every record back as
   * RECORD_VERSION, a Hardcore run's as HC_RECORD.
   */
  v: typeof HC_RECORD | typeof RECORD_VERSION | 5 | 4 | 3;
  /** Random, made as the boss fell: the server takes each once. */
  runId: string;
  /** The save's anonymous id (meta.ts Save.leaderboard). The server keeps only its hash. */
  player: string;
  name: string | null;
  /** The game's build line, "20261024.1 · 82066fb". */
  build: string;
  platform: 'web' | 'desktop';
  lang: 'en' | 'ko';
  /** As the boss fell, on the player's clock (ISO). */
  endedAt: string;
  board: Board;
  /** Seconds on the difficulty (or the tier) to the boss's fall. */
  time: number;
  /** The run began above level 1: it went on past Baal, or started from her bank. */
  continued: boolean;
  /** A tier's act, 1-5, or the Moo Moo Farm, or a Pandemonium level (HOR-6176), or Uber Tristram (HOR-6185). */
  act?: TierAct;
  /** A replay of a cleared tier (HOR-1333). */
  replay?: boolean;
  /** A tier's affixes, by name. */
  affixes?: string[];
  hero: HeroRecord;
  /** Her mercenary, or none (none hired, or he hadn't joined yet). Records from before him have none. */
  merc?: MercRecord;
  /** The run's pace (HOR-2866): its kills over the seconds since they began, and her damage (and her mercenary's) since the meter began. */
  pace?: Pace;
  flags: Flag[];
  notes: Note[];
  /**
   * Her climb record (HOR-3060, climb.ts): her hero id and her Terror clears since the last run the service confirmed,
   * with what its item checks read of the save. From version 4; none for a class that hasn't reached the tiers.
   */
  climb?: ClimbRecord;
  /** Hardcore's (HOR-3540): a run of a Hardcore save, on Hardcore's boards. Version 7's, and only its. */
  mode?: 'hc';
  /** Her life record (HOR-3540, life.ts): every run since the service last confirmed one, this one's among them. Version 7's. */
  life?: LifeRecord;
  /**
   * A Terror tier clear's checkpoints as the game kept them (HOR-5971, checks.ts): how many reached or wait to reach the
   * service (`n`), and the seal its saved ones' chain ends on (`h`, the run id with none). The service holds them to
   * what it took; never stored.
   */
  checks?: { n: number; h: string };
  /**
   * The chase ledger's (HOR-6135, chase.ts): the save's finds and spends of the ubers' chase items that no stored clear
   * has confirmed yet, by id. The service holds the clear to them and logs them; never stored.
   */
  chase?: ChaseRecord;
}

/**
 * How fast the run went (HOR-2866): its kills and the seconds they came in (game leaderboard.ts runPace: from the run's
 * start, or a kept hero's on her clock; a run gone on past Baal's from the run's, so at least the record's time), and
 * the damage meter's total (damageMeter.ts: hers, her summons' and her mercenary's) over the seconds it counted. Builds
 * before HOR-4168 sent the hero's whole clock as `seconds` for a run from a kept hero, a tier's among them: killSeconds.
 */
export interface Pace {
  kills: number;
  seconds: number;
  damage: number;
  damageSeconds: number;
  /**
   * The meter's biggest sources (HOR-3152), the largest first: each its key (damageMeter.ts meterKey: a skill's id,
   * `gear <id>`, a summon's group, `merc`, `attack`...) and its damage over the run, whole. Their sum is within `damage`.
   * For tuning skills from what players build; none from a record before the waves' build.
   */
  sources?: [string, number][];
}

/**
 * The seconds a run's kills came in (HOR-4168), for its kills a minute: a tier's run's time, as its kills always count
 * from the tier's start (an older build's `seconds` were her whole clock, a hundred times a clear's); a difficulty's,
 * its pace's own (an older build's from a kept hero's start were her clock too, and can't be told apart).
 */
export function killSeconds(record: Pick<RunRecord, 'board' | 'time'>, pace: Pace) {
  return record.board.kind === 'tier' ? record.time : pace.seconds;
}

/** The most sources a run's pace carries. */
export const PACE_SOURCES = 8;
/** A source's key the service keeps: the meter's, as the game makes them; the game sends no other (runPace). */
const SOURCE_KEY = /^[A-Za-z][\w .:-]{0,47}$/;
export const sourceKeyFits = (key: string) => SOURCE_KEY.test(key);

/** A pace's sources as sent, or null where they don't make sense (more than PACE_SOURCES, a bad key, past the total). */
function readSources(raw: unknown, total: number): [string, number][] | null {
  if (!Array.isArray(raw) || raw.length > PACE_SOURCES) return null;
  const out: [string, number][] = [];
  let sum = 0;
  for (const s of raw) {
    if (!Array.isArray(s) || s.length !== 2 || typeof s[0] !== 'string' || !SOURCE_KEY.test(s[0]) || !Number.isInteger(s[1]) || s[1] < 0 || s[1] > 1e18) return null;
    if (out.some(([key]) => key === s[0])) return null;
    sum += s[1];
    out.push([s[0], s[1]]);
  }
  return sum <= total + out.length ? out : null;
}

export const LIMITS = {
  body: 64_000,
  skills: MAX_SLOTS,
  passives: MAX_SLOTS,
  gear: SLOTS.length,
  /** His seven slots (D2's four, an amulet and two rings, HOR-8679), and room for a record that says more (integrity flags it). */
  mercGear: SLOTS.length,
  /** The Charms window's 32 cells (HOR-1367; 20 before HOR-9458), a Small Charm each at most. */
  charms: CHARM_CELLS.columns * CHARM_CELLS.rows,
  lines: 40,
  line: 160,
  stats: 60,
  label: 60,
  value: 60,
  name: 64,
  id: 40,
  affixes: 12,
  /** One item's own JSON, in characters. */
  item: 6000,
  /**
   * A mercenary's pick's level (HOR-8921): his type's for his level plus his gear's +to All Skills (mercView.ts mercPick,
   * HOR-2706), with no cap of its own. Since his amulet and two rings (HOR-8679) live's stood at 110; 99 refused them.
   */
  mercPickLevel: 9999,
  /** A run's time: an hour a tier is the save's own cap (resume.ts MAX_RUN_TIME); a difficulty gets a day. */
  time: 86_400,
  /** A run's world seconds: a week, past any run's. */
  paceSeconds: 604_800,
} as const;

/** A run's id, as the game makes it and the API names it (GET /runs/<id>). */
export const RUN_ID = /^[A-Za-z0-9_-]{16,32}$/;
const PLAYER = /^[A-Za-z0-9_-]{16,32}$/;
const BUILD = /^[A-Za-z0-9.+_\- ·]{1,40}$/;
const ID = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const TOP_KEYS = new Set(['v', 'runId', 'player', 'name', 'build', 'platform', 'lang', 'endedAt', 'board', 'time', 'continued', 'act', 'replay', 'affixes', 'hero', 'merc', 'pace', 'flags', 'notes', 'climb', 'mode', 'life', 'checks', 'chase']);
const MERC_KEYS = new Set(['type', 'typeName', 'name', 'level', 'dead', 'picks', 'gear', 'stats', 'ranks', 'wares']);
const MERC_STAT_KEYS = new Set(['strength', 'dexterity', 'damage', 'defense', 'life', 'lifeMax', 'resist']);
const ELEMENTS = ['fire', 'cold', 'lightning', 'poison'] as const;
const WARES = ['life', 'resist', 'defense'] as const;
const PACE_KEYS = new Set(['kills', 'seconds', 'damage', 'damageSeconds', 'sources']);
const HERO_KEYS = new Set(['class', 'level', 'xp', 'glow', 'slots', 'skills', 'passives', 'trees', 'attributes', 'points', 'stats', 'numbers', 'gear', 'swap', 'charms', 'findRanks', 'charsiRanks', 'gold']);
/** The slots of a weapon set (HOR-5670): the record's `swap` holds these alone. */
export const SWAP_SLOTS: readonly LbSlot[] = ['weapon', 'shield'];
const NUMBER_KEYS = ['life', 'strength', 'dexterity', 'vitality', 'energy', 'fireResist', 'coldResist', 'lightningResist', 'poisonResist', 'magicFind'] as const;
const COLORS = new Set(['white', 'blue', 'red', 'grey']);
const RARITIES = new Set(['normal', 'magic', 'rare', 'unique']);

/** Text as a record may hold it: no control, zero-width or bidirectional characters (report.ts cleanText's rule), NFC. */
export function cleanLine(text: string) {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿￹-￻]/g, '')
    .normalize('NFC')
    .trim();
}

export type Refusal = { error: string };

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** The most gold a record's `hero.gold` says (HOR-6054): past any bank, short of a double's exact whole numbers. */
const GOLD_MOST = 1e15;
const isInt = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
const isNum = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const onlyKeys = (o: Record<string, unknown>, keys: Set<string>) => Object.keys(o).every((k) => keys.has(k));

function text(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string' || raw.length > max * 2) return null;
  const clean = cleanLine(raw);
  return clean && [...clean].length <= max ? clean : null;
}

function attrs(raw: unknown, max: number): Record<LbAttr, number> | null {
  if (!isPlainObject(raw) || !onlyKeys(raw, new Set(ATTRS))) return null;
  const out = {} as Record<LbAttr, number>;
  for (const a of ATTRS) {
    if (!isNum(raw[a], 0, max)) return null;
    out[a] = raw[a] as number;
  }
  return out;
}

/** A JSON value small and plain enough to keep: objects, arrays, strings, finite numbers, booleans, depth 6. */
function plainJson(value: unknown, depth = 0): boolean {
  if (depth > 6) return false;
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.length <= 64 && value.every((v) => plainJson(v, depth + 1));
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  return keys.length <= 32 && keys.every((k) => k.length <= 40 && plainJson(value[k], depth + 1));
}

/** A worn item: version 2's packed one, or version 1's with its lines, packed here and its lines dropped. */
function gear(raw: unknown, version: number): GearRecord | Refusal {
  if (version >= 2) {
    if (!isPlainObject(raw) || !onlyKeys(raw, new Set(['slot', 'item']))) return { error: 'gear' };
    if (typeof raw.slot !== 'string' || !(SLOTS as readonly string[]).includes(raw.slot)) return { error: 'gear' };
    if (JSON.stringify(raw.item ?? null).length > LIMITS.item) return { error: 'gear' };
    const item = readPacked(raw.item);
    const name = item && text(item.n, LIMITS.name);
    const base = item && text(item.b, LIMITS.name);
    if (!item || !name || !base) return { error: 'gear' };
    return { slot: raw.slot as LbSlot, item: { ...item, n: name, b: base } };
  }
  if (!isPlainObject(raw) || !onlyKeys(raw, new Set(['slot', 'item', 'name', 'base', 'rarity', 'lines']))) return { error: 'gear' };
  if (typeof raw.slot !== 'string' || !(SLOTS as readonly string[]).includes(raw.slot)) return { error: 'gear' };
  if (!isPlainObject(raw.item) || !plainJson(raw.item) || JSON.stringify(raw.item).length > LIMITS.item) return { error: 'gear' };
  const name = text(raw.name, LIMITS.name);
  const base = raw.base === null ? null : text(raw.base, LIMITS.name);
  if (!name || base === undefined || (raw.base !== null && base === null)) return { error: 'gear' };
  if (typeof raw.rarity !== 'string' || !RARITIES.has(raw.rarity)) return { error: 'gear' };
  if (!Array.isArray(raw.lines) || raw.lines.length > LIMITS.lines) return { error: 'gear' };
  const lines: GearLine[] = [];
  for (const line of raw.lines) {
    if (!isPlainObject(line) || !onlyKeys(line, new Set(['text', 'color']))) return { error: 'gear' };
    const t = text(line.text, LIMITS.line);
    if (!t || typeof line.color !== 'string' || !COLORS.has(line.color)) return { error: 'gear' };
    lines.push({ text: t, color: line.color as GearLine['color'] });
  }
  const item = packItem(raw.item);
  return item ? { slot: raw.slot as LbSlot, item } : { error: 'gear' };
}

/**
 * A skill's or passive's `mod` (HOR-3048): none, or an option's id, from version 3. Whether it's one of that skill's
 * options, and no more of them than a class's points, is legit.ts's.
 */
const modFits = (mod: unknown, version: number) => mod === undefined || (version >= 3 && typeof mod === 'string' && ID.test(mod));

function hero(raw: unknown, version: number): HeroRecord | Refusal {
  if (!isPlainObject(raw) || !onlyKeys(raw, HERO_KEYS)) return { error: 'hero' };
  if (typeof raw.class !== 'string' || !(CLASSES as readonly string[]).includes(raw.class)) return { error: 'class' };
  if (!isInt(raw.level, 1, MAX_LEVEL)) return { error: 'level' };
  if (!isNum(raw.xp, 0, 1e12)) return { error: 'xp' };
  if (typeof raw.glow !== 'boolean') return { error: 'hero' };
  if (!isInt(raw.slots, 1, MAX_SLOTS)) return { error: 'slots' };
  if (!Array.isArray(raw.skills) || raw.skills.length > LIMITS.skills) return { error: 'skills' };
  const skills: SkillRecord[] = [];
  for (const s of raw.skills) {
    if (!isPlainObject(s) || !onlyKeys(s, new Set(['id', 'name', 'level', 'tree', 'mod']))) return { error: 'skills' };
    const name = text(s.name, LIMITS.name);
    if (typeof s.id !== 'string' || !ID.test(s.id) || !name || !isInt(s.level, 1, 99) || !isInt(s.tree, 1, 3) || !modFits(s.mod, version)) return { error: 'skills' };
    skills.push({ id: s.id, name, level: s.level, tree: s.tree, ...(s.mod !== undefined && { mod: s.mod as string }) });
  }
  if (!Array.isArray(raw.passives) || raw.passives.length > LIMITS.passives) return { error: 'passives' };
  const passives: PassiveRecord[] = [];
  for (const p of raw.passives) {
    if (!isPlainObject(p) || !onlyKeys(p, new Set(['id', 'name', 'level', 'mod']))) return { error: 'passives' };
    const name = text(p.name, LIMITS.name);
    if (typeof p.id !== 'string' || !ID.test(p.id) || !name || !isInt(p.level, 1, 99) || !modFits(p.mod, version)) return { error: 'passives' };
    passives.push({ id: p.id, name, level: p.level, ...(p.mod !== undefined && { mod: p.mod as string }) });
  }
  if (!Array.isArray(raw.trees) || raw.trees.length !== 3 || !raw.trees.every((t) => isInt(t, 0, 99))) return { error: 'trees' };
  const attributes = attrs(raw.attributes, 10_000);
  if (!attributes) return { error: 'attributes' };
  const p = raw.points;
  if (!isPlainObject(p) || !onlyKeys(p, new Set(['cards', 'spent', 'unspent', 'charsi', 'tomes']))) return { error: 'points' };
  const cards = attrs(p.cards, 2000);
  const spent = attrs(p.spent, 10_000);
  const charsi = attrs(p.charsi, 10_000);
  if (!cards || !spent || !charsi || !isInt(p.unspent, 0, 10_000) || !isNum(p.tomes, 0, 1000)) return { error: 'points' };
  if (!Array.isArray(raw.stats) || raw.stats.length > LIMITS.stats) return { error: 'stats' };
  const stats: HeroRecord['stats'] = [];
  for (const row of raw.stats) {
    if (!isPlainObject(row) || !onlyKeys(row, new Set(['label', 'value']))) return { error: 'stats' };
    const label = text(row.label, LIMITS.label);
    const value = typeof row.value === 'string' && row.value.trim() === '' ? '' : text(row.value, LIMITS.value);
    if (!label || value === null) return { error: 'stats' };
    stats.push({ label, value });
  }
  const n = raw.numbers;
  if (!isPlainObject(n) || !onlyKeys(n, new Set(NUMBER_KEYS)) || !NUMBER_KEYS.every((k) => isNum(n[k], -10_000, 1e9))) return { error: 'numbers' };
  if (!Array.isArray(raw.gear) || raw.gear.length > LIMITS.gear) return { error: 'gear' };
  const worn: GearRecord[] = [];
  for (const g of raw.gear) {
    const clean = gear(g, version);
    if ('error' in clean) return clean;
    worn.push(clean);
  }
  // Her weapon set put away (HOR-5670): a weapon and a shield at most, each in its slot once. Whether its items are
  // within their rolls is legit.ts's, as the worn ones'.
  let swap: GearRecord[] | undefined;
  if (raw.swap !== undefined) {
    if (!Array.isArray(raw.swap) || raw.swap.length > SWAP_SLOTS.length) return { error: 'gear' };
    swap = [];
    for (const g of raw.swap) {
      const clean = gear(g, version);
      if ('error' in clean) return clean;
      if (!SWAP_SLOTS.includes(clean.slot) || swap.some((s) => s.slot === clean.slot)) return { error: 'gear' };
      swap.push(clean);
    }
  }
  // Her Charms window (HOR-1367): from version 3; each charm on a cell of its grid (8×4 since HOR-9458). Whether it's a charm the game
  // gives, and no two overlap, is legit.ts's.
  let charms: CharmRecord[] | undefined;
  if (raw.charms !== undefined) {
    if (version < 3 || !Array.isArray(raw.charms) || raw.charms.length > LIMITS.charms) return { error: 'charms' };
    charms = [];
    for (const c of raw.charms) {
      if (!isPlainObject(c) || !onlyKeys(c, new Set(['at', 'item']))) return { error: 'charms' };
      const at = c.at;
      if (!Array.isArray(at) || at.length !== 2 || !isInt(at[0], 0, CHARM_CELLS.columns - 1) || !isInt(at[1], 0, CHARM_CELLS.rows - 1)) return { error: 'charms' };
      if (JSON.stringify(c.item ?? null).length > LIMITS.item) return { error: 'charms' };
      const item = readPacked(c.item);
      const name = item && text(item.n, LIMITS.name);
      const base = item && text(item.b, LIMITS.name);
      if (!item || !name || !base) return { error: 'charms' };
      charms.push({ at: [at[0], at[1]], item: { ...item, n: name, b: base } });
    }
  }
  // Charsi's find ranks (HOR-4797): his ranks to the maximum, then whole ones past it. Malformed, they're left out
  // rather than the run refused: the `ranks` rule then reads them off her screen, as it does a record from before.
  let findRanks: FindRanks | undefined;
  const f = raw.findRanks;
  const pair = (v: unknown) => Array.isArray(v) && v.length === 2 && isNum(v[0], 0, CHARSI_FIND_RANKS) && isInt(v[1], 0, MAX_EXTRA_RANKS);
  if (isPlainObject(f) && onlyKeys(f, new Set(['magicFind', 'goldFind'])) && pair(f.magicFind) && pair(f.goldFind))
    findRanks = { magicFind: [...(f.magicFind as [number, number])], goldFind: [...(f.goldFind as [number, number])] };
  // Every ware's ranks (HOR-5357), left out when malformed as the find ranks are.
  const charsiRanks = raw.charsiRanks === undefined ? null : readCharsiRanks(raw.charsiRanks);
  // The save's gold (HOR-6054), left out when malformed as the ranks are: no rule reads it.
  const gold = isInt(raw.gold, 0, GOLD_MOST) ? raw.gold : null;
  return {
    class: raw.class as LbClass,
    level: raw.level,
    xp: raw.xp,
    glow: raw.glow,
    slots: raw.slots,
    skills,
    passives,
    trees: raw.trees as [number, number, number],
    attributes,
    points: { cards, spent, unspent: p.unspent as number, charsi, tomes: p.tomes as number },
    stats,
    numbers: Object.fromEntries(NUMBER_KEYS.map((k) => [k, n[k] as number])) as HeroRecord['numbers'],
    gear: worn,
    ...(swap?.length && { swap }),
    ...(charms && { charms }),
    ...(findRanks && { findRanks }),
    ...(charsiRanks && { charsiRanks }),
    ...(gold !== null && { gold }),
  };
}

/** Her mercenary, checked as her own fields are: types, lengths and allowed values; what he couldn't be is integrity's. */
function merc(raw: unknown, version: number): MercRecord | Refusal {
  const refused = { error: 'merc' };
  if (!isPlainObject(raw) || !onlyKeys(raw, MERC_KEYS)) return refused;
  if (typeof raw.type !== 'string' || !(MERC_TYPES as readonly string[]).includes(raw.type)) return refused;
  const typeName = text(raw.typeName, LIMITS.name);
  const name = text(raw.name, LIMITS.name);
  if (!typeName || !name || !isInt(raw.level, 1, MAX_LEVEL) || typeof raw.dead !== 'boolean') return refused;
  if (!Array.isArray(raw.picks) || raw.picks.length > MERC_PICKS) return refused;
  const picks: MercPickRecord[] = [];
  for (const p of raw.picks) {
    if (!isPlainObject(p) || !onlyKeys(p, new Set(['id', 'name', 'level', 'opensAt']))) return refused;
    const pickName = text(p.name, LIMITS.name);
    if (typeof p.id !== 'string' || !ID.test(p.id) || !pickName || !isInt(p.level, 0, LIMITS.mercPickLevel) || !isInt(p.opensAt, 1, MAX_LEVEL)) return refused;
    picks.push({ id: p.id, name: pickName, level: p.level, opensAt: p.opensAt });
  }
  if (!Array.isArray(raw.gear) || raw.gear.length > LIMITS.mercGear) return refused;
  const worn: GearRecord[] = [];
  for (const g of raw.gear) {
    const clean = gear(g, version);
    if ('error' in clean) return refused;
    worn.push(clean);
  }
  const s = raw.stats;
  if (!isPlainObject(s) || !onlyKeys(s, MERC_STAT_KEYS)) return refused;
  const n = (v: unknown) => isNum(v, -10_000, 1e9);
  if (!['strength', 'dexterity', 'defense', 'life', 'lifeMax'].every((k) => n(s[k]))) return refused;
  if (!Array.isArray(s.damage) || s.damage.length !== 2 || !s.damage.every(n)) return refused;
  const resist = s.resist;
  if (!isPlainObject(resist) || !onlyKeys(resist, new Set(ELEMENTS)) || !ELEMENTS.every((e) => n(resist[e]))) return refused;
  const wares = (o: unknown) => (isPlainObject(o) && onlyKeys(o, new Set(WARES)) && WARES.every((k) => isNum(o[k], 0, 100_000)) ? (Object.fromEntries(WARES.map((k) => [k, o[k] as number])) as MercRecord['ranks']) : null);
  const ranks = wares(raw.ranks);
  const gives = wares(raw.wares);
  if (!ranks || !gives) return refused;
  return {
    type: raw.type as LbMercType,
    typeName,
    name,
    level: raw.level,
    dead: raw.dead,
    picks,
    gear: worn,
    stats: {
      strength: s.strength as number,
      dexterity: s.dexterity as number,
      damage: [s.damage[0] as number, s.damage[1] as number],
      defense: s.defense as number,
      life: s.life as number,
      lifeMax: s.lifeMax as number,
      resist: Object.fromEntries(ELEMENTS.map((e) => [e, resist[e] as number])) as MercRecord['stats']['resist'],
    },
    ranks,
    wares: gives,
  };
}

function board(raw: unknown): Board | null {
  if (!isPlainObject(raw)) return null;
  if (raw.kind === 'difficulty' && onlyKeys(raw, new Set(['kind', 'difficulty'])) && (DIFFICULTIES as readonly unknown[]).includes(raw.difficulty)) {
    return { kind: 'difficulty', difficulty: raw.difficulty as LbDifficulty };
  }
  if (raw.kind === 'tier' && onlyKeys(raw, new Set(['kind', 'tier'])) && isInt(raw.tier, 1, MAX_TIER)) return { kind: 'tier', tier: raw.tier };
  return null;
}

/** The record, checked field by field, or why it's refused (a fixed code, never the offending value). */
export function validateRecord(raw: unknown, stored = false): RunRecord | Refusal {
  if (!isPlainObject(raw)) return { error: 'not_an_object' };
  if (!onlyKeys(raw, TOP_KEYS)) return { error: 'unknown_field' };
  if (typeof raw.v !== 'number' || !VERSIONS.has(raw.v)) return { error: 'version' };
  const version = raw.v;
  if (typeof raw.runId !== 'string' || !RUN_ID.test(raw.runId)) return { error: 'run_id' };
  if (typeof raw.player !== 'string' || !PLAYER.test(raw.player)) return { error: 'player' };
  if (raw.name !== null && typeof raw.name !== 'string') return { error: 'name' };
  if (typeof raw.build !== 'string' || !BUILD.test(raw.build)) return { error: 'build' };
  if (raw.platform !== 'web' && raw.platform !== 'desktop') return { error: 'platform' };
  if (raw.lang !== 'en' && raw.lang !== 'ko') return { error: 'lang' };
  if (typeof raw.endedAt !== 'string' || !ISO.test(raw.endedAt) || Number.isNaN(Date.parse(raw.endedAt))) return { error: 'ended_at' };
  const where = board(raw.board);
  if (!where) return { error: 'board' };
  const tier = where.kind === 'tier';
  if (!isNum(raw.time, 0, LIMITS.time)) return { error: 'time' };
  if (typeof raw.continued !== 'boolean') return { error: 'continued' };
  // A tier's act and replay only on a tier's board.
  if (raw.act !== undefined && !(tier && (raw.act === 'cows' || raw.act === FINALE_ACT_NAME || (UBER_ACTS as readonly unknown[]).includes(raw.act) || isInt(raw.act, 1, 5)))) return { error: 'act' };
  if (raw.replay !== undefined && !(tier && typeof raw.replay === 'boolean')) return { error: 'replay' };
  let affixes: string[] | undefined;
  if (raw.affixes !== undefined) {
    if (!tier || !Array.isArray(raw.affixes) || raw.affixes.length > LIMITS.affixes) return { error: 'affixes' };
    affixes = [];
    for (const a of raw.affixes) {
      const t = text(a, LIMITS.name);
      if (!t) return { error: 'affixes' };
      affixes.push(t);
    }
  }
  const h = hero(raw.hero, version);
  if ('error' in h) return h;
  // Her mercenary, or none: a record from before him has no field, and null is none too.
  const m = raw.merc === undefined || raw.merc === null ? null : merc(raw.merc, version);
  if (m && 'error' in m) return m;
  const p = raw.pace;
  if (p !== undefined && !(isPlainObject(p) && onlyKeys(p, PACE_KEYS) && isNum(p.kills, 0, 1e9) && isNum(p.seconds, 0, LIMITS.paceSeconds) && isNum(p.damage, 0, 1e18) && isNum(p.damageSeconds, 0, LIMITS.paceSeconds))) return { error: 'pace' };
  // Its sources (HOR-3152), from the waves' build (version 5) on.
  const sources = p?.sources === undefined ? undefined : version >= 5 ? readSources(p.sources, p.damage as number) : null;
  if (sources === null) return { error: 'pace' };
  if (!Array.isArray(raw.flags) || !raw.flags.every((f) => (FLAGS as readonly unknown[]).includes(f))) return { error: 'flags' };
  if (!Array.isArray(raw.notes) || !raw.notes.every((f) => (NOTES as readonly unknown[]).includes(f))) return { error: 'notes' };
  // Her climb record (HOR-3060): its shape here; its fingerprints, clocks and dates are the service's walk's (climb.ts).
  const climb = raw.climb === undefined ? undefined : version >= 4 ? readClimbRecord(raw.climb) : null;
  if (climb === null) return { error: 'climb' };
  // Hardcore's (HOR-3540): version 7 is a Hardcore run's, with her life record; no other version has either.
  const hc = version === HC_RECORD;
  if (hc ? raw.mode !== 'hc' : raw.mode !== undefined) return { error: 'mode' };
  // A stored Hardcore run is kept without its life record (server/leaderboardHc.ts): read back, it has none, and that
  // isn't a fault. readLifeRecord(undefined) is null, so it's never asked of one (HOR-4106: every stored Hardcore record
  // read back as refused, its run page 404 and the clean-up unable to write its reasons again).
  const life = hc ? (stored && raw.life === undefined ? undefined : readLifeRecord(raw.life)) : raw.life === undefined ? undefined : null;
  if (life === null || (hc && !life && !(stored && raw.life === undefined))) return { error: 'life' };
  // Its checkpoints' count and seal (HOR-5971), a tier's alone.
  const c = raw.checks;
  if (c !== undefined && !(tier && isPlainObject(c) && Object.keys(c).length === 2 && isInt(c.n, 0, 1024) && typeof c.h === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(c.h))) return { error: 'checks' };
  // The chase ledger's finds and spends (HOR-6135), from the checkpoints' build (version 6) on.
  const chase = version >= 6 ? readChaseRecord(raw.chase, RUN_ID) : raw.chase === undefined ? undefined : null;
  if (chase === null) return { error: 'chase' };
  return {
    v: hc ? HC_RECORD : RECORD_VERSION,
    runId: raw.runId,
    player: raw.player,
    // A name the rule refuses is dropped, not the run: the row shows her class.
    name: cleanName(raw.name),
    build: raw.build,
    platform: raw.platform,
    lang: raw.lang,
    endedAt: raw.endedAt,
    board: where,
    time: raw.time,
    continued: raw.continued,
    ...(raw.act !== undefined && { act: raw.act as TierAct }),
    ...(raw.replay !== undefined && { replay: raw.replay as boolean }),
    ...(affixes && { affixes }),
    hero: h,
    ...(m && { merc: m }),
    ...(p !== undefined && { pace: { kills: p.kills as number, seconds: p.seconds as number, damage: p.damage as number, damageSeconds: p.damageSeconds as number, ...(sources && { sources }) } }),
    flags: [...new Set(raw.flags as Flag[])],
    notes: [...new Set(raw.notes as Note[])],
    ...(climb && { climb }),
    ...(hc && { mode: 'hc' as const }),
    ...(life && { life }),
    ...(c !== undefined && { checks: { n: c.n as number, h: c.h as string } }),
    ...(chase && { chase }),
  };
}

/**
 * A death in a Terror tier as the game sends it at once (HOR-3060, POST /deaths): the player, the build, the hero's
 * class and her climb record, its last step the death. The service walks it to hold the death on her chain (chains.ts);
 * it's never a run, and nothing of it is shown.
 */
/**
 * A death's record version from the Terror waves' build on (HOR-3067): 1 before it, a death in the old tiers, which the
 * service no longer walks (server/leaderboard.ts POST /deaths, HOR-3098).
 */
export const DEATH_WAVES = 2;

export interface DeathRecord {
  /** DEATH_WAVES from the waves' build; 1 from 20261025.1. */
  v: 1 | typeof DEATH_WAVES;
  player: string;
  build: string;
  class: LbClass;
  climb: ClimbRecord;
}

/** A death's record checked as a run's are, or why it's refused (a fixed code). */
export function validateDeath(raw: unknown): DeathRecord | Refusal {
  if (!isPlainObject(raw)) return { error: 'not_an_object' };
  if (!onlyKeys(raw, new Set(['v', 'player', 'build', 'class', 'climb']))) return { error: 'unknown_field' };
  if (raw.v !== 1 && raw.v !== DEATH_WAVES) return { error: 'version' };
  if (typeof raw.player !== 'string' || !PLAYER.test(raw.player)) return { error: 'player' };
  if (typeof raw.build !== 'string' || !BUILD.test(raw.build)) return { error: 'build' };
  if (typeof raw.class !== 'string' || !(CLASSES as readonly string[]).includes(raw.class)) return { error: 'class' };
  const climb = readClimbRecord(raw.climb);
  if (!climb || !climb.steps.at(-1)?.x) return { error: 'climb' };
  return { v: raw.v, player: raw.player, build: raw.build, class: raw.class as LbClass, climb };
}

// ---- Hardcore's calls (HOR-3540, life.ts): each run's check-in, its acts, its end, and the heroes asked after ----

/** Hardcore's calls' version. */
export const HC_CALLS = 1;
/** A hero's key (climb.ts heroKey): never her id. */
const KEY = /^[0-9a-f]{16}$/;
/** The save's own mark on a hero who never ranks (HOR-3539's, src/game/meta.ts Hero.unranked), as the game says it. */
export type SaveMark = 'edited' | 'restored';

/**
 * What every call that walks her life record carries: the save's player id, her name, the build, her class, her level
 * and experience as she stands (the ladder's), her record (life.ts LifeRecord, under her key) and the save's mark.
 */
export interface HcCall {
  v: typeof HC_CALLS;
  player: string;
  name: string | null;
  build: string;
  class: LbClass;
  level: number;
  xp: number;
  life: LifeRecord;
  mark?: SaveMark;
}

/** A run's check-in (POST /hc/checkin): her record ending on its check-in step, and the run's ticket. */
export interface HcCheckIn extends HcCall {
  ticket: string;
}

/** A run's end that isn't a clear or a death (POST /hc/checkout): SAVE AND EXIT or a tier's time limit, her record ending on its exit. */
export type HcCheckOut = HcCall;

/** An act begun (POST /hc/act): her key, the run's ticket, where (life.ts WHERE) and its step's fingerprint on her record. */
export interface HcAct {
  v: typeof HC_CALLS;
  key: string;
  ticket: string;
  where: string;
  h: string;
}

/** A Hardcore death (POST /hc/deaths): any death, her record ending on it, and where she fell, as the ladder shows it. */
export interface HcDeathRecord extends HcCall {
  fell: LifeDeath;
}

/** The common fields of Hardcore's calls, checked as a run's are, or why they're refused. */
function hcCall(raw: unknown, keys: string[]): (HcCall & { raw: Record<string, unknown> }) | Refusal {
  if (!isPlainObject(raw)) return { error: 'not_an_object' };
  if (!onlyKeys(raw, new Set(['v', 'player', 'name', 'build', 'class', 'level', 'xp', 'life', 'mark', ...keys]))) return { error: 'unknown_field' };
  if (raw.v !== HC_CALLS) return { error: 'version' };
  if (typeof raw.player !== 'string' || !PLAYER.test(raw.player)) return { error: 'player' };
  if (raw.name !== undefined && raw.name !== null && typeof raw.name !== 'string') return { error: 'name' };
  if (typeof raw.build !== 'string' || !BUILD.test(raw.build)) return { error: 'build' };
  if (typeof raw.class !== 'string' || !(CLASSES as readonly string[]).includes(raw.class)) return { error: 'class' };
  if (!isInt(raw.level, 1, MAX_LEVEL) || !isNum(raw.xp, 0, 1e12)) return { error: 'level' };
  if (raw.mark !== undefined && raw.mark !== 'edited' && raw.mark !== 'restored') return { error: 'mark' };
  const life = readLifeRecord(raw.life);
  if (!life) return { error: 'life' };
  return { v: HC_CALLS, player: raw.player, name: cleanName(raw.name ?? null), build: raw.build, class: raw.class as LbClass, level: raw.level, xp: raw.xp, life, ...(raw.mark !== undefined && { mark: raw.mark as SaveMark }), raw };
}

/** A check-in, its record ending on its own ticket's step, or why it's refused. */
export function validateCheckIn(raw: unknown): HcCheckIn | Refusal {
  const call = hcCall(raw, ['ticket']);
  if ('error' in call) return call;
  const { raw: r, ...rest } = call;
  const last = rest.life.steps.at(-1);
  if (typeof r.ticket !== 'string' || !TICKET.test(r.ticket) || last?.k !== 'i' || last.t !== r.ticket) return { error: 'ticket' };
  return { ...rest, ticket: r.ticket };
}

/** A check-out, its record ending on its exit, or why it's refused. */
export function validateCheckOut(raw: unknown): HcCheckOut | Refusal {
  const call = hcCall(raw, []);
  if ('error' in call) return call;
  const { raw: _, ...rest } = call;
  const last = rest.life.steps.at(-1);
  return last?.k === 'e' && last.e === 'x' ? rest : { error: 'life' };
}

/** An act begun, or why it's refused. */
export function validateAct(raw: unknown): HcAct | Refusal {
  if (!isPlainObject(raw)) return { error: 'not_an_object' };
  if (!onlyKeys(raw, new Set(['v', 'key', 'ticket', 'where', 'h']))) return { error: 'unknown_field' };
  if (raw.v !== HC_CALLS) return { error: 'version' };
  if (typeof raw.key !== 'string' || !KEY.test(raw.key)) return { error: 'key' };
  if (typeof raw.ticket !== 'string' || !TICKET.test(raw.ticket)) return { error: 'ticket' };
  if (typeof raw.where !== 'string' || !WHERE.test(raw.where)) return { error: 'where' };
  if (typeof raw.h !== 'string' || !KEY.test(raw.h)) return { error: 'h' };
  return { v: HC_CALLS, key: raw.key, ticket: raw.ticket, where: raw.where, h: raw.h };
}

/** Where a hero fell, as a death sends it (fallen.ts FallenHero's), or null. */
export function readFell(raw: unknown): LifeDeath | null {
  if (!isPlainObject(raw) || !onlyKeys(raw, new Set(['difficulty', 'tier', 'act', 'side', 'at', 'by', 'skill', 'end']))) return null;
  const { difficulty, tier, act, side, at, by, skill, end } = raw;
  if (!(DIFFICULTIES as readonly unknown[]).includes(difficulty) || !isInt(act, 1, 5) || !isInt(at, 0, 4_102_444_800)) return null;
  if ((tier !== undefined && !isInt(tier, 1, MAX_TIER)) || (side !== undefined && side !== 'cows' && side !== 'tristram') || (end !== undefined && end !== 'startOver')) return null;
  const who = by === undefined ? undefined : text(by, LIMITS.name);
  const what = skill === undefined ? undefined : text(skill, LIMITS.name);
  if (who === null || what === null) return null;
  return { difficulty: difficulty as LbDifficulty, ...(tier !== undefined && { tier: tier as number }), act, ...(side !== undefined && { side: side as LifeDeath['side'] }), at, ...(who && { by: who }), ...(what && { skill: what }), ...(end !== undefined && { end: 'startOver' as const }) };
}

/** A Hardcore death, its record ending on it, or why it's refused. */
export function validateHcDeath(raw: unknown): HcDeathRecord | Refusal {
  const call = hcCall(raw, ['fell']);
  if ('error' in call) return call;
  const { raw: r, ...rest } = call;
  const last = rest.life.steps.at(-1);
  if (last?.k !== 'e' || last.e !== 'd') return { error: 'life' };
  const fell = readFell(r.fell);
  if (!fell) return { error: 'fell' };
  return { ...rest, fell };
}

/** The living heroes a game asks after (POST /hc/heroes): at most one a class, by key. */
export function validateHeroes(raw: unknown): { keys: string[] } | Refusal {
  if (!isPlainObject(raw) || !onlyKeys(raw, new Set(['v', 'keys'])) || raw.v !== HC_CALLS) return { error: 'version' };
  if (!Array.isArray(raw.keys) || raw.keys.length > CLASSES.length || !raw.keys.every((k) => typeof k === 'string' && KEY.test(k))) return { error: 'keys' };
  return { keys: [...new Set(raw.keys as string[])] };
}

/**
 * A run as the service stored it (api.ts StoredRun: the record, its player the public id, `receivedAt`, and why it's
 * unverified, HOR-3060), read back from its file through validateRecord, so a version 1 line comes back as this
 * version; null when it isn't one.
 */
export function readStoredRun(raw: unknown): (RunRecord & { receivedAt: string; unverified?: Why[] }) | null {
  if (!isPlainObject(raw) || typeof raw.receivedAt !== 'string' || !ISO.test(raw.receivedAt)) return null;
  const { receivedAt, unverified, ...record } = raw;
  if (unverified !== undefined && !(Array.isArray(unverified) && unverified.length && unverified.every((w) => (WHYS as readonly unknown[]).includes(w)))) return null;
  // A Hardcore run is stored without its life record, as every run without its climb record.
  const valid = validateRecord(record, true);
  return 'error' in valid ? null : { ...valid, receivedAt: receivedAt as string, ...(unverified !== undefined && { unverified: unverified as Why[] }) };
}

/** Hardcore's boards' keys start with it (HOR-3540). */
export const HC_PREFIX = 'hc-';
/** Whether a board's key is Hardcore's. */
export const hcBoard = (key: string) => key.startsWith(HC_PREFIX);
/** A board's key without Hardcore's prefix (`hc-hell` as `hell`, HOR-3541): one mode's statistics read it so. */
export const plainBoard = (key: string) => (hcBoard(key) ? key.slice(HC_PREFIX.length) : key);

/**
 * The board's key, as the API names it: `normal`, `nightmare`, `hell`, `tier-<N>`; a Hardcore run's (HOR-3540) the same
 * with `hc-` before it, its own boards, which no Softcore run reaches and none of whose runs reach Softcore's.
 */
export const boardKey = (b: Board, mode?: 'hc') => `${mode === 'hc' ? HC_PREFIX : ''}${b.kind === 'difficulty' ? b.difficulty : `tier-${b.tier}`}`;

/** A key back to its board (`hc`: Hardcore's), or null. */
export function parseBoardKey(key: string): (Board & { hc?: true }) | null {
  const hc = hcBoard(key);
  const bare = hc ? key.slice(HC_PREFIX.length) : key;
  const mark = hc ? { hc: true as const } : {};
  if ((DIFFICULTIES as readonly string[]).includes(bare)) return { kind: 'difficulty', difficulty: bare as LbDifficulty, ...mark };
  const m = /^tier-([1-9]\d{0,3})$/.exec(bare);
  return m && Number(m[1]) <= MAX_TIER ? { kind: 'tier', tier: Number(m[1]), ...mark } : null;
}

/** A board key's Terror tier (`tier-12`, `hc-tier-12`), or 0. */
export function tierOfKey(key: string) {
  const m = /^(?:hc-)?tier-(\d+)$/.exec(key);
  return m ? Number(m[1]) : 0;
}

/**
 * The public id a player's rows carry: the SHA-256 of the save's id, 16 hex characters. The server keeps only this;
 * the game works out its own to find her rows.
 */
export async function publicId(player: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`d2s-leaderboard:${player}`)));
  return Array.from(digest.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}
