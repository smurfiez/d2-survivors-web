// Hardcore's fallen (HOR-3537, docs/design/2026-10-26-hardcore.md "The fallen"): each Hardcore hero who died, kept in
// her save for good (Save.fallen), the newest first. What a grave in the camp (HOR-3538) and the Hardcore ladder
// (HOR-3540, HOR-3541) say of her: her class, level and experience, where she fell (a difficulty or a Terror tier, an
// act or a side area), when, the run's time, what killed her, and her worn gear packed as the leaderboard packs it
// (src/leaderboard/pack.ts). The newest FALLEN_GEAR keep their gear (about 4 KB each); older ones keep the rest, a few
// dozen bytes. None comes back: no swap, no code (a Hardcore save makes none), no import. Read strictly as the save
// loads (readFallen), and sealed with the rest of it.
//
// Pure: no DOM, no storage. The death that writes one is hardcoreDeath.ts's.
import { packItem, readPacked, type PackedItem } from '../leaderboard/pack.ts';
import type { ClassName } from './classes/kit.ts';
import { CLASS_TREES } from './classes/trees.ts';
import { MAX_LEVEL } from './config.ts';
import { DIFFICULTIES, type Difficulty } from './difficulty.ts';
import type { EquipSlot, Item } from './items.ts';

/** The fallen who keep their worn gear, the newest: older ones keep the rest of their record. */
export const FALLEN_GEAR = 12;
/** The most the save keeps, past which the oldest go: a bound for a strict read, far past any player's dead. */
export const MAX_FALLEN = 10_000;

/** A dead Hardcore hero, as Save.fallen keeps her. */
export interface FallenHero {
  cls: ClassName;
  level: number;
  xp: number;
  /** Her difficulty, Hell's for a Terror tier. */
  difficulty: Difficulty;
  /** The Terror tier she fell in, if one. */
  tier?: number;
  /**
   * The best Terror tier she'd cleared, if any (terror.ts bestTier), wherever she fell: the gear she found there is still
   * the stash's, which the leaderboard's item check allows (climb.ts deepTier, HOR-4730). Unset in a death from before.
   */
  best?: number;
  /** Her act, 1-5 (Act I's for a side area). */
  act: number;
  /** The side area she fell in: the Secret Cow Level, or Tristram (acts/index.ts sideName). */
  side?: 'cows' | 'tristram';
  /** When, in seconds since 1970. */
  at: number;
  /** The run's time on her difficulty, in seconds (Game.ts difficultyTime). */
  time: number;
  /** What killed her (deathCause.ts): the monster's name, in English as the game keeps it, and its skill or missile. */
  by?: string;
  skill?: string;
  /** Buried living by Hardcore's START OVER (hardcoreDeath.ts buryAll) rather than slain: unset for a death. */
  end?: 'startOver';
  /** Her permanent hero id (climb.ts), where she had one: her grave's and the service's key (HOR-3539, HOR-3540). */
  hero?: string;
  /** Her worn gear, packed by slot (pack.ts packItem): the newest FALLEN_GEAR only. */
  gear?: Partial<Record<EquipSlot, PackedItem>>;
}

const CLASSES = Object.keys(CLASS_TREES) as ClassName[];
const SLOTS: readonly EquipSlot[] = ['weapon', 'head', 'amulet', 'shield', 'body', 'gloves', 'ring1', 'ring2', 'belt', 'boots'];
/** Her experience at most: D2's level 99, with room. */
export const MAX_XP = 1e10;
/** A run's time at most, in seconds: a day. Her record holds no more (hardcoreDeath.ts fallenOf), so it always reads. */
export const MAX_TIME = 86_400;
/** The latest a death may say it was, in seconds since 1970: the year 2200. */
const MAX_AT = 7_258_118_400;
const HERO_ID = /^[A-Za-z0-9_-]{22}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/** Her worn gear packed by slot, as the leaderboard packs an item (pack.ts); an item that won't pack is left out. */
export function packGear(worn: Partial<Record<EquipSlot, Item>>): FallenHero['gear'] {
  const gear: NonNullable<FallenHero['gear']> = {};
  for (const slot of SLOTS) {
    const packed = worn[slot] ? packItem(worn[slot]) : null;
    if (packed) gear[slot] = packed;
  }
  return Object.keys(gear).length ? gear : undefined;
}

/**
 * `hero` laid among `fallen`, the newest first: the newest FALLEN_GEAR keep their gear, older ones lose it, and past
 * MAX_FALLEN the oldest go. A new list; `fallen` is left as it was.
 */
export function addFallen(fallen: readonly FallenHero[] | undefined, hero: FallenHero): FallenHero[] {
  return [hero, ...(fallen ?? [])].slice(0, MAX_FALLEN).map((h, i) => {
    if (i < FALLEN_GEAR || !h.gear) return h;
    const { gear: _, ...rest } = h;
    return rest;
  });
}

/** One fallen hero from a save, strictly: each field of its kind and in range, or null. */
function readOne(raw: unknown, keepGear: boolean): FallenHero | null {
  if (!isRecord(raw)) return null;
  const { cls, level, xp, difficulty, tier, best, act, side, at, time, by, skill, end, hero, gear } = raw;
  if (!CLASSES.includes(cls as ClassName) || !isInt(level, 1, MAX_LEVEL) || !isInt(xp, 0, MAX_XP)) return null;
  if (!DIFFICULTIES.includes(difficulty as Difficulty) || !isInt(act, 1, 5) || !isInt(at, 0, MAX_AT) || !isInt(time, 0, MAX_TIME)) return null;
  if ((tier !== undefined && !isInt(tier, 1, 9999)) || (best !== undefined && !isInt(best, 1, 9999))) return null;
  if (side !== undefined && side !== 'cows' && side !== 'tristram') return null;
  if ((by !== undefined && !isName(by)) || (skill !== undefined && !isName(skill))) return null;
  if (end !== undefined && end !== 'startOver') return null;
  if (hero !== undefined && !(typeof hero === 'string' && HERO_ID.test(hero))) return null;
  const read: FallenHero = {
    cls: cls as ClassName,
    level,
    xp,
    difficulty: difficulty as Difficulty,
    ...(tier !== undefined && { tier: tier as number }),
    ...(best !== undefined && { best: best as number }),
    act,
    ...(side !== undefined && { side: side as FallenHero['side'] }),
    at,
    time,
    ...(by !== undefined && { by: by as string }),
    ...(skill !== undefined && { skill: skill as string }),
    ...(end !== undefined && { end: 'startOver' as const }),
    ...(hero !== undefined && { hero: hero as string }),
  };
  if (keepGear && isRecord(gear)) {
    const kept: NonNullable<FallenHero['gear']> = {};
    for (const slot of SLOTS) {
      const packed = Object.hasOwn(gear, slot) ? readPacked(gear[slot]) : null;
      if (packed) kept[slot] = packed;
    }
    if (Object.keys(kept).length) read.gear = kept;
  }
  return read;
}

/**
 * Save.fallen from a save, strictly: a list of at most MAX_FALLEN, each entry read whole (readOne) or dropped, the
 * newest FALLEN_GEAR read keeping their gear. Unset for none, or for anything that isn't a list.
 */
export function readFallen(raw: unknown): FallenHero[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: FallenHero[] = [];
  for (const entry of raw.slice(0, MAX_FALLEN)) {
    const hero = readOne(entry, out.length < FALLEN_GEAR);
    if (hero) out.push(hero);
  }
  return out.length ? out : undefined;
}
