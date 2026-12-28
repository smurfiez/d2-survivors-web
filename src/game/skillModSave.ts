// Skill modifiers in the save (HOR-2581, docs/design/2026-10-23-skill-modifiers.md): each class's points (one a book,
// up to MAX_MOD_POINTS) and the option each of its skills has turned on, a point each. A point is taken back and put on
// another skill or option at any time from the skill window (d2hud.ts), and it applies in every run that holds that
// skill, a fresh one too: the hero is made with them (Game.makePlayer, Player.skillMods).
import { kitFor } from './classes/index.ts';
import type { ClassName } from './classes/kit.ts';
import { DEBUG } from './config.ts';
import type { Save } from './meta.ts';
import { MOD_CARRIED, SKILL_MODS } from './skillMods.ts';

/** The most points a hero may use. */
export const MAX_MOD_POINTS = 10;

/** One class's skill modifiers: its points, and the option each skill has on, by skill id. */
export interface ModRecord {
  points: number;
  on: Partial<Record<string, string>>;
}

/** Whether `skill` is one of `cls`'s and `option` one of its options. */
const optionOf = (cls: ClassName, skill: string, option: unknown) => {
  const kit = kitFor(cls);
  if (!kit || !(Object.hasOwn(kit.skills, skill) || Object.hasOwn(kit.passives, skill))) return false;
  return typeof option === 'string' && !!SKILL_MODS[skill]?.some((o) => o.id === option);
};

/**
 * The records a save holds, as far as they make sense: a whole number of points up to MAX_MOD_POINTS, and options that
 * are the class's skills' own, no more of them than its points. Anything else is dropped (an option a later build took
 * away gives its point back), never the save.
 */
export function readModRecords(raw: unknown, classes: readonly ClassName[]): Save['skillMods'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const read: NonNullable<Save['skillMods']> = {};
  for (const cls of classes) {
    const entry = (raw as Record<string, unknown>)[cls];
    if (!entry || typeof entry !== 'object') continue;
    const { points, on } = entry as Record<string, unknown>;
    if (typeof points !== 'number' || !Number.isInteger(points) || points < 0) continue;
    const record: ModRecord = { points: Math.min(points, MAX_MOD_POINTS), on: {} };
    if (on && typeof on === 'object') {
      for (const [skill, option] of Object.entries(on)) {
        if (Object.keys(record.on).length >= record.points) break;
        if (optionOf(cls, skill, option)) record.on[skill] = option as string;
      }
    }
    if (record.points > 0 || Object.keys(record.on).length > 0) read[cls] = record;
  }
  return Object.keys(read).length ? read : undefined;
}

/** `cls`'s points: all it has (?modpoints=N raises it in a dev build), those on a skill, and those free. */
export function modPoints(save: Save, cls: ClassName) {
  const record = save.skillMods?.[cls];
  const total = Math.max(record?.points ?? 0, import.meta.env.DEV ? DEBUG.modPoints : 0);
  const used = Object.keys(record?.on ?? {}).length;
  return { total, used, free: Math.max(0, total - used) };
}

/** The option `cls` has on for each skill, as the hero is made with them (Player.skillMods). */
export function skillModsOf(save: Save, cls: ClassName): Partial<Record<string, string>> {
  return { ...save.skillMods?.[cls]?.on };
}

/**
 * Turns `option` of `skill` on for `cls`, a point taken from those free, or off again with `null` (or the option it
 * has on), its point given back; another option of the same skill takes the same point. False when nothing changed:
 * no point free, or no such option.
 */
export function setSkillMod(save: Save, cls: ClassName, skill: string, option: string | null): boolean {
  const on = save.skillMods?.[cls]?.on ?? {};
  const current = on[skill];
  if (option === null || option === current) {
    if (!current) return false;
    delete save.skillMods![cls]!.on[skill];
    return true;
  }
  if (!optionOf(cls, skill, option)) return false;
  if (!current && modPoints(save, cls).free <= 0) return false;
  const records = (save.skillMods ??= {});
  const record = (records[cls] ??= { points: 0, on: {} });
  // A dev build's ?modpoints lends points the save doesn't hold: they're written as it uses them.
  record.points = Math.max(record.points, Math.min(MAX_MOD_POINTS, Object.keys(record.on).length + (current ? 0 : 1)));
  record.on[skill] = option;
  return true;
}

/** Gives `cls` one more point (a book read), up to MAX_MOD_POINTS; false at the cap. */
export function addModPoint(save: Save, cls: ClassName): boolean {
  const records = (save.skillMods ??= {});
  const record = (records[cls] ??= { points: 0, on: {} });
  if (record.points >= MAX_MOD_POINTS) return false;
  record.points++;
  return true;
}

/**
 * Gives back `cls`'s points on skills and passives a re-drafted build doesn't hold (`held`, HOR-2907): an option on a
 * skill she drafted away stayed on it, counted as used, and read as a point lost to Akara's re-draft. How many. A base
 * whose option its evolution carries (MOD_CARRIED: Raise Skeleton's under Revive) is held with it: the build holds the
 * evolution's id, and the option came off at every re-draft (HOR-4848).
 */
export function freeUnheldMods(save: Save, cls: ClassName, held: Iterable<string>): number {
  const on = save.skillMods?.[cls]?.on;
  if (!on) return 0;
  const keep = new Set(held);
  const skills = (kitFor(cls)?.skills ?? {}) as Partial<Record<string, { evolution?: { into: string } }>>;
  for (const base of Object.keys(MOD_CARRIED)) {
    const into = skills[base]?.evolution?.into;
    if (into && keep.has(into)) keep.add(base);
  }
  let freed = 0;
  for (const skill of Object.keys(on)) {
    if (keep.has(skill)) continue;
    delete on[skill];
    freed++;
  }
  return freed;
}
