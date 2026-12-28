// The classes whose hero-select art didn't extract (HOR-3047), and the lines that say so at the foot of the hero
// select (heroSelect.ts). The extraction leaves out a class it found no art for: the Assassin and the Druid are Lord of
// Destruction's, in d2exp.mpq, and players lost them without a word (one asked how to unlock them); the other five are
// Diablo II's own, their hero-select art in d2data.mpq and their art in play in d2char.mpq, and a player who had only
// the expansion's two was told to get d2exp.mpq (HOR-5682).
import { ROSTER } from '../classes/index.ts';
import { tr } from '../lang/index.ts';

/** Lord of Destruction's classes, whose art is in d2exp.mpq (D2R's install holds all seven). */
export const EXPANSION_CLASSES: readonly string[] = ['assassin', 'druid'];

/** What to do when only Lord of Destruction's classes are missing. */
export const EXPANSION_ADVICE = "Extract again from a Diablo II with Lord of Destruction's files (d2exp.mpq)";
/** When only Diablo II's own five are. */
export const BASE_ADVICE = 'Repair Diablo II and extract again (d2char.mpq and d2data.mpq hold these heroes)';
/** When some of each are. */
export const BOTH_ADVICE = 'Repair Diablo II and Lord of Destruction and extract again (d2char.mpq, d2data.mpq, d2exp.mpq)';

/** The ids of the classes `art` lacks, in ROSTER's order. */
export function missingClassIds(art: Partial<Record<string, unknown>>): string[] {
  return ROSTER.filter((entry) => !art[entry.id]).map((entry) => entry.id);
}

/** The lines for the classes `art` lacks, none with all seven: their names in the game's language (`translate`). */
export function missingClasses(art: Partial<Record<string, unknown>>, translate: (text: string) => string = tr): string[] {
  const ids = missingClassIds(art);
  if (!ids.length) return [];
  const names = ROSTER.filter((entry) => ids.includes(entry.id)).map((entry) => translate(entry.name));
  const expansion = ids.some((id) => EXPANSION_CLASSES.includes(id));
  const base = ids.some((id) => !EXPANSION_CLASSES.includes(id));
  return [`Missing from your files: ${names.join(', ')}`, base && expansion ? BOTH_ADVICE : base ? BASE_ADVICE : EXPANSION_ADVICE];
}

/**
 * warlock.json's reason for a classic Diablo II's extraction (tools/extract-warlock.ts): D2R's Warlock is only in a
 * D2R install, and a player who installed D2R after the app found their classic game had no word of it (HOR-9513).
 */
export const CLASSIC_EXTRACTION = 'not in this install (a classic one)';
/** Why there's no Warlock on the hero select. */
export const WARLOCK_MISSING = "No Warlock: he comes from Diablo II: Resurrected's files";
/** And where the app switches to them: the menu's Re-extract game files…, then the setup's Change folder. */
export const WARLOCK_ADVICE = "Re-extract game files… from the app menu, then Change folder to D2R's";

/**
 * The lines for the Warlock missing from a classic extraction in the desktop app (HOR-9513): `reason` is warlock.json's
 * (warlockReport), `desktop` whether the app's menu is there to switch. None where he's installed, on the website, or
 * for a D2R install without him or his part failing (the diagnostics say those).
 */
export function warlockMissing(reason: string | null, desktop: boolean): string[] {
  return desktop && reason === CLASSIC_EXTRACTION ? [WARLOCK_MISSING, WARLOCK_ADVICE] : [];
}

/** The diagnostics' line for the classes `art` lacks (HOR-5682), in English; null with all seven. */
export function missingClassesNote(art: Partial<Record<string, unknown>>): string | null {
  const ids = missingClassIds(art);
  return ids.length ? `hero select: no art for ${ids.join(', ')} in frontend.json` : null;
}
