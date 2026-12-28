// Akara keeps the build from before a hero's last reset (HOR-7957): her re-draft, her stats-only reset (HOR-8314) or a
// Token of Absolution's in the camp, to restore. A player (ko) asked to save the build before Akara's reset, so a reset
// that came out worse can be undone. D2's Akara resets the skills and stat points for good; here the old build is kept
// beside the new one until the hero banks again (her next Baal, or Terror tier cleared), and Akara's menu restores it,
// free, once.
//
// - **What's kept:** her bank and her saved run as they stood just before the reset (meta.ts resetHero,
//   resetHeroStats, absolve in the camp), whole, and her Skill Modifier options. A reset takes only her build
//   (resume.ts resetSnapshot, resetStats: skills, passives, trees, stat points, the cards banished, the picks owed), so
//   where each still stands as the reset left it (`standOf`: difficulty, act, world time, level, experience), the build kept is that hero's own, drafted
//   fairly once, and no other hero's.
// - **Restoring** puts the build kept back into her bank, and into her saved run while that's still the run the
//   re-draft reset; a run started or played on since keeps the build it plays. Her options come back where the skills
//   are hers and a point is free. Cain's Tomes and Books the re-draft gave back stay to read again: their choices were
//   never part of the build.
// - **Free:** the re-draft's own price (a free reset or its gold) was paid and isn't given back, so restoring costs
//   nothing more; given back, every re-draft would be free to fish for cards with.
// - **Never trusted from outside:** a top-level field of the save, which only the camp's actions write (a run's batch
//   may not, online/runPatch.ts forbidden) and no save code carries; a save marked edited, or holding more stat points
//   than D2 gives, keeps none.
import { SAVE_CLASSES } from './classes/trees.ts';
import type { ClassName } from './classes/kit.ts';
import type { Save } from './meta.ts';
import { readKept, readSavedRun, type SavedRun } from './resume.ts';
import { freeUnheldMods, setSkillMod } from './skillModSave.ts';

/** The build kept from before `cls`'s last re-draft, and where her bank and saved run stood just after it. */
export interface KeptBuild {
  bank: SavedRun;
  run?: SavedRun;
  /** Her Skill Modifier options as they stood, by skill. */
  mods?: Record<string, string>;
  /** Where her bank stood as the re-draft left it (`standOf`). */
  at: string;
  /** Where her saved run stood as the re-draft left it, where she had one. */
  runAt?: string;
}

const CLASS_LIST = SAVE_CLASSES;

/** Where a bank or saved run stands, which a re-draft never changes and play does: its difficulty, act, clock, level and experience. */
export const standOf = (r: SavedRun) => `${r.difficulty}|${r.act}|${r.time}|${r.run.level}|${r.run.xp}`;

/** What a re-draft about to start would keep of `cls`: her bank, her saved run and her options, copied; null with no bank. */
export function beforeRedraft(save: Save, cls: ClassName): Omit<KeptBuild, 'at' | 'runAt'> | null {
  const hero = save.heroes?.[cls];
  if (!hero?.kept) return null;
  const mods = save.skillMods?.[cls]?.on;
  const on = mods && Object.keys(mods).length ? (structuredClone(mods) as Record<string, string>) : undefined;
  return { bank: structuredClone(hero.kept), ...(hero.run && { run: structuredClone(hero.run) }), ...(on && { mods: on }) };
}

/** `before`, taken just ahead of the re-draft that's now done, kept for `cls` with where it left her. The caller writes the save. */
export function keepBuild(save: Save, cls: ClassName, before: Omit<KeptBuild, 'at' | 'runAt'>) {
  const hero = save.heroes?.[cls];
  if (!hero?.kept) return dropKept(save, cls);
  const kept: KeptBuild = { ...before, at: standOf(hero.kept), ...(before.run && hero.run && { runAt: standOf(hero.run) }) };
  save.buildKept = { ...save.buildKept, [cls]: kept };
}

/** `cls`'s build kept, gone (a start over, a swap, a re-draft that keeps none). */
export function dropKept(save: Save, cls: ClassName) {
  if (!save.buildKept?.[cls]) return;
  const { [cls]: _, ...rest } = save.buildKept;
  if (Object.keys(rest).length) save.buildKept = rest;
  else delete save.buildKept;
}

/** The build Akara can restore for `cls` now: its level, or null with none kept or her bank moved on since. */
export function restorable(save: Pick<Save, 'buildKept' | 'heroes'>, cls: ClassName): { level: number } | null {
  const kept = save.buildKept?.[cls];
  const bank = save.heroes?.[cls]?.kept;
  return kept && bank && standOf(bank) === kept.at ? { level: kept.bank.run.level } : null;
}

/**
 * The build kept from before `cls`'s last re-draft put back (HOR-7957): into her bank, into her saved run while it's the
 * one the re-draft reset, her options where they fit; the kept build gone. Null, nothing changed, where `restorable`
 * says none. `run`: whether her saved run took it too; `freed`: options her re-drafted build had that it doesn't hold.
 * The caller checks the save again (meta.ts legitAgain) and writes it.
 */
export function restoreBuild(save: Save, cls: ClassName): { run: boolean; freed: number } | null {
  if (!restorable(save, cls)) return null;
  const kept = save.buildKept![cls]!;
  const hero = save.heroes![cls]!;
  const into = (target: SavedRun, from: SavedRun) => {
    target.build = structuredClone(from.build);
    const { redraft: _, ...counters } = target.run;
    target.run = { ...counters, ...(from.run.redraft !== undefined && { redraft: from.run.redraft }) };
  };
  into(hero.kept!, kept.bank);
  const run = !!(kept.run && kept.runAt && hero.run && standOf(hero.run) === kept.runAt);
  if (run) into(hero.run!, kept.run!);
  const held = [hero.kept!, ...(hero.run ? [hero.run] : [])].flatMap((r) => [...r.build.skills.map((s) => s.id), ...Object.keys(r.build.passives)]);
  const freed = freeUnheldMods(save, cls, held);
  for (const [skill, option] of Object.entries(kept.mods ?? {})) if (!save.skillMods?.[cls]?.on[skill] && held.includes(skill)) setSkillMod(save, cls, skill, option);
  dropKept(save, cls);
  return { run, freed };
}

/**
 * The builds a stored save keeps, as far as they make sense: a known class's, its bank one resume.ts readKept accepts and
 * its run one readSavedRun does, its marks strings, its options strings. What doesn't is dropped, never the save.
 */
export function readBuildKept(raw: unknown): Save['buildKept'] {
  if (!isRecord(raw)) return undefined;
  const read: NonNullable<Save['buildKept']> = {};
  for (const cls of CLASS_LIST) {
    const entry = raw[cls];
    if (!isRecord(entry) || typeof entry.at !== 'string' || entry.at.length > 200) continue;
    const bank = readKept(entry.bank, cls);
    if (!bank) continue;
    const kept: KeptBuild = { bank, at: entry.at };
    if (entry.run !== undefined) {
      const run = readSavedRun(entry.run, cls);
      if (run && typeof entry.runAt === 'string' && entry.runAt.length <= 200) Object.assign(kept, { run, runAt: entry.runAt });
    }
    if (isRecord(entry.mods)) {
      const mods = Object.fromEntries(Object.entries(entry.mods).filter(([k, v]) => /^[A-Za-z0-9_-]{1,40}$/.test(k) && typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v))) as Record<string, string>;
      if (Object.keys(mods).length) kept.mods = mods;
    }
    read[cls] = kept;
  }
  return Object.keys(read).length ? read : undefined;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// ——— Akara's menu (akaraMenu.ts) and what a restore says (Game.ts openAkara) ———

/** The line restored builds go under, and what it says. */
export const RESTORE_LABEL = 'Restore your last build';
export const restoreNote = (level: number) => `Your level ${level} build from before your last reset · free`;
export const RESTORE_LASTS = "Kept until your hero's next Baal or Terror tier";
export const RESTORE_REPLACES = 'Your build as it is now is replaced.';
export const RESTORED = 'Your build from before the reset is back';
