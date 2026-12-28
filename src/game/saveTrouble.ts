// When the save can't be written or read back (HOR-591), the player is told, and nothing they had is thrown away.
//
// - Written: writeSave (meta.ts) used to swallow a storage that refused it (full, a private window, site data blocked)
//   without a word, so SAVE AND EXIT looked done and the next page had nothing: the run started over. Each write's
//   outcome is noted here (saveWritable), the first refusal goes into the diagnostics, and Game says so in D2's popup
//   before it exits, and on the HUD when an act's start couldn't be saved.
// - Read: a stored save that isn't JSON, or a hero's saved run that this version's strict reader refuses (resume.ts
//   readSavedRun), was dropped as the save loaded and gone at the next write: CONTINUE silently had nothing. Now its
//   text goes aside first, untouched, under a key of its own that the game never reads back as a save (an inert
//   string: nothing parses, runs or shows it), and the main menu says what was kept. Reading stays exactly as strict
//   as before: the payload is kept whole or not at all, never half loaded.
import { diagnostics } from './diagnostics.ts';
import { hardcore, saveKeys } from './saveMode.ts';
import type { TextColor } from './ui.ts';

/**
 * Where an unreadable payload is kept: beside the save's own key (a preview's namespace keeps its own apart, and each mode
 * its own, saveMode.ts), the whole save at `unreadable` as before, a hero's saved run at `unreadable/run/<class>`.
 */
export const asidePrefix = () => saveKeys().aside;
/** The largest payload kept aside (a saved run is a few KB, a whole save a few hundred): past it, only noted. */
export const MAX_ASIDE_CHARS = 2_000_000;

/** A popup's words (frontend/betaNote.ts Note): its title, its text under it, and coloured lines under that (online's, HOR-7092). */
export interface SaveNote {
  title: string;
  text: string;
  lines?: { text: string; color?: TextColor; font?: 'font16' | 'font30'; gap?: number }[];
}

let writable = true;
let refusalNoted = false;
/** What the main menu has to tell, by what it's about: each said once however often the save is read again. */
const pending = new Map<string, SaveNote>();
const told = new Set<string>();

/** A save write's outcome: the first refusal on this page goes into the diagnostics, with why. */
export function noteWrite(ok: boolean, error?: unknown) {
  writable = ok;
  if (ok || refusalNoted) return;
  refusalNoted = true;
  const why = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  diagnostics.note('error', `save: this browser refused to store it (${why})`);
}

/**
 * What gives way when storage refuses the save (HOR-1254): steps that each free some room, in the order they're tried,
 * and say whether they freed any. The REPORT queue's (report.ts) shares the save's quota: its screenshots go first, then
 * the queue. writeSave tries again after each step that freed room.
 */
const roomSteps: (() => boolean)[] = [];

/** Adds `steps` to what gives way for the save, after those already there. */
export function makeRoomForSave(...steps: (() => boolean)[]) {
  roomSteps.push(...steps);
}

/** The steps that give way for the save, in order. */
export function roomForSave(): readonly (() => boolean)[] {
  return roomSteps;
}

/** Whether the last save written was stored (true before the first). */
export function saveWritable() {
  return writable;
}

/** Tells the main menu `note`, once for `key` on this page. Never on the online server's upgrade (withAsides): no menu there. */
export function tell(key: string, note: SaveNote) {
  if (scoped || told.has(key)) return;
  pending.set(key, note);
}

/** The next thing the main menu has to tell, taken: null with none. */
export function takeSaveNote(): SaveNote | null {
  const [entry] = pending;
  if (!entry) return null;
  const [key, note] = entry;
  pending.delete(key);
  told.add(key);
  return note;
}

/**
 * Keeps `text` (`what`: the save, a hero's saved run) under asidePrefix() + `name`, untouched, before the save that held it
 * is written over. True once it's there (already, or now); false where storage refuses it or it's past MAX_ASIDE_CHARS,
 * noted in the diagnostics either way.
 */
export function setAside(name: string, text: string, what: string, why = 'could not be read'): boolean {
  const key = asidePrefix() + name;
  if (text.length > MAX_ASIDE_CHARS) {
    diagnostics.note('error', `save: ${what} ${why}, and at ${text.length} characters is too big to keep aside`);
    return false;
  }
  if (scoped) {
    scoped.set(name, text);
    return true;
  }
  try {
    if (localStorage.getItem(key) !== text) localStorage.setItem(key, text);
    diagnostics.note('error', `save: ${what} ${why}; kept aside as ${key}`);
    return true;
  } catch (error) {
    diagnostics.note('error', `save: ${what} ${why}, and storage refused to keep it aside (${String(error)})`);
    return false;
  }
}

/**
 * The asides of one save upgraded on the online server (HOR-7765, meta.ts upgradeSave), by name, in place of the
 * device's storage while `run` runs: the account object's own, so one account's never meets another's in the Worker's
 * shared memory (its localStorage is the shim's, gameShim.ts). Nothing is told the main menu meanwhile. `run` is
 * synchronous, so no other call can run inside it.
 */
let scoped: Map<string, string> | null = null;

export function withAsides<T>(asides: Map<string, string>, run: () => T): T {
  const before = scoped;
  scoped = asides;
  try {
    return run();
  } finally {
    scoped = before;
  }
}

/** The popup for a save that can't be written, as SAVE AND EXIT GAME is pressed (Game.saveAndExit). */
export const UNWRITABLE_NOTE: SaveNote = {
  title: 'Your game could not be saved',
  text: 'This browser would not store it: its storage is full, or turned off (a private window, or site data blocked). CONTINUE still works until this page is closed. Allow this site to keep data, or free up space, then save again.',
};

/** The HUD's line as an act's start couldn't be saved. */
export const UNWRITABLE_LINE = "Your game could not be saved: this browser's storage is full or turned off";

/** The main menu's popup for a save that wasn't JSON, kept aside whole (`kept`) or not. */
export function unreadableSaveNote(kept: boolean): SaveNote {
  return {
    title: 'Your save could not be read',
    text: kept
      ? 'It is kept aside in this browser, untouched, and a new save starts now. Send a REPORT and it can be looked at.'
      : 'This browser would not keep it aside either, so a new save starts now. Send a REPORT, please.',
  };
}

/**
 * The main menu's popup for a save a newer version wrote (HOR-1252), kept aside whole (`kept`) or not: this version
 * plays it as far as it can and saves it as its own, which drops what only the newer one knows.
 */
export function newerSaveNote(kept: boolean): SaveNote {
  return {
    title: 'Your save is from a newer version',
    text: kept
      ? 'This version plays it as far as it can. The save as the newer version left it is kept aside, untouched, and the newer version brings back what this one can not keep.'
      : 'This version plays it as far as it can, and this browser would not keep the newer copy aside: what only the newer version knows may be lost. Send a REPORT, please.',
  };
}

/** HOR-3097: a save from before the Terror waves (HOR-3067) has every hero's climb started again at tier 1. */
export const TERROR_RESTART_NOTE: SaveNote = {
  title: 'Terror starts again',
  text: 'Terror tiers now come in nine waves of monsters, then the boss. Every hero climbs again from tier 1, and the Terror leaderboard starts empty. Your heroes keep their levels, builds and gear.',
};

/**
 * HOR-8337: the tier boxes (meta.ts boxTiers, terror.ts TIER_BOXES) moved the Terror tiers of the class named `name`
 * (its hero's name, "Sorceress") to start at `tier`. One a class, said once.
 */
export function tierBoxNote(name: string, tier: number): SaveNote {
  return {
    title: 'Terror tiers rebalanced',
    text: `Deep Terror tiers are much harder now, so your ${name} starts again at Terror ${tier}. Your hero keeps level, build and gear.`,
  };
}

/**
 * A save that holds D2R's Warlock, read by a game without the Warlock (HOR-4429, warlockSave.ts): that game reads only
 * the seven classes and what it knows, so a save it wrote would lose the Warlock's hero, records and items. It plays the
 * save, and writes nothing (meta.ts writeSave): the stored save stays whole until a game with the Warlock reads it.
 */
export const WARLOCK_HELD_NOTE: SaveNote = {
  title: 'Your save needs Diablo II: Resurrected',
  text: "Your save has Diablo II: Resurrected's Warlock or items, and these game files are from Diablo II without them. You can play, but nothing is saved, and your save can't be started over or replaced here, so it stays as it is. In Hardcore, a hero who dies here is still dead. Extract your game files from Diablo II: Resurrected again to play it and save.",
};

/** SAVE AND EXIT's popup while the save is held for the Warlock (WARLOCK_HELD_NOTE). */
export const WARLOCK_UNSAVED_NOTE: SaveNote = {
  title: 'Your game could not be saved',
  text: "Your save has Diablo II: Resurrected's Warlock or items, and these game files are from Diablo II without them, so nothing played here is saved. Your save stays as it was. Extract your game files from Diablo II: Resurrected again to play it and save.",
};

/** The HUD's line as an act's start isn't saved, while the save is held for the Warlock. */
export const WARLOCK_UNSAVED_LINE = "Not saved: your save needs Diablo II: Resurrected's game files";
/** Hardcore's: a death is written whatever else isn't (graves.ts), so the line says so where the note may not have shown (Codex review 7). */
export const WARLOCK_UNSAVED_HC_LINE = "Not saved: your save needs Diablo II: Resurrected's game files. A hero who dies is still dead";

let heldForWarlock = false;

/** Holds every write of the save on this page (meta.ts loadSave): it has the Warlock, and these game files don't. */
export function holdForWarlock() {
  heldForWarlock = true;
  writable = false;
}

/** The save replaced on purpose (START OVER, an import, COPY TO OFFLINE): what's written now is the player's choice. */
export function releaseWarlockHold() {
  heldForWarlock = false;
  writable = true;
}

/** Whether the save is held for the Warlock (holdForWarlock). */
export function warlockHeld() {
  return heldForWarlock;
}

/** SAVE AND EXIT's popup for a save that wasn't written: held for the Warlock, or refused by storage. */
export function unwritableNote(): SaveNote {
  return heldForWarlock ? WARLOCK_UNSAVED_NOTE : UNWRITABLE_NOTE;
}

/** The HUD's line for an act's start that wasn't saved: held for the Warlock, or refused by storage. */
export function unwritableLine(): string {
  return heldForWarlock ? (hardcore() ? WARLOCK_UNSAVED_HC_LINE : WARLOCK_UNSAVED_LINE) : UNWRITABLE_LINE;
}

/** The main menu's popup once a version that reads it has brought back what an older one dropped (HOR-1252). */
export const NEWER_BACK_NOTE: SaveNote = {
  title: 'Back in your save',
  text: "An older version played your save for a while and could not keep everything on your items or Charsi's wares. It was kept aside, and is back now.",
};

/**
 * The main menu's popup for a save played back from the desktop app's copy (HOR-2418, desktop/saveCopy.ts): this
 * computer's storage came up with no save, and the copy beside it had one.
 */
export const COPY_BACK_NOTE: SaveNote = {
  title: 'Your save is back',
  text: "This computer's storage came up empty. The app's own copy of your save was there, and your heroes are back from it.",
};

/**
 * The main menu's popup for a save played back from the browser's backup copy (HOR-2928, webCopy.ts): the website's
 * storage came up with no save, and the copy in IndexedDB had one.
 */
export const WEB_COPY_BACK_NOTE: SaveNote = {
  title: 'Your save is back',
  text: "This browser's storage came up empty. The game's backup copy of your save was there, and your heroes are back from it.",
};

/** The main menu's popup for `hero`'s saved run that this version can't read, kept aside (`kept`) or not. */
export function unreadableRunNote(hero: string, kept: boolean): SaveNote {
  return {
    title: 'A saved run could not be read',
    text: kept
      ? `The ${hero}'s saved run is not one this version can start, so CONTINUE does not offer it for now. It is kept aside, untouched, and comes back once a version can read it.`
      : `The ${hero}'s saved run is not one this version can start, and this browser would not keep it aside. Send a REPORT, please.`,
  };
}

/** What was kept aside as `name` (setAside), as it was stored; null with nothing there or no storage. */
export function readAside(name: string): string | null {
  if (scoped) return scoped.get(name) ?? null;
  try {
    return localStorage.getItem(asidePrefix() + name);
  } catch {
    return null;
  }
}

/** Takes what was kept aside as `name` away, once it's back in the save (meta.ts recoverAside). */
export function dropAside(name: string) {
  if (scoped) {
    scoped.delete(name);
    return;
  }
  try {
    localStorage.removeItem(asidePrefix() + name);
  } catch {
    // Blocked storage: it stays, and reads back the same next time.
  }
}

/** The main menu's popup for `hero`'s kept hero for `start` that this version can't start, kept aside (`kept`) or not. */
export function unreadableSnapshotNote(hero: string, start: string, kept: boolean): SaveNote {
  return {
    title: 'A kept hero could not be read',
    text: kept
      ? `The ${hero} kept for ${start} is not one this version can start, so ${start} starts at level 1 for now. It is kept aside, untouched, and comes back once a version can read it.`
      : `The ${hero} kept for ${start} is not one this version can start, and storage would not keep it aside. Send a REPORT, please.`,
  };
}

/** The main menu's popups as what was kept aside before is back in the save (meta.ts recoverAside). */
/** The main menu's popup for a class's hero (her bank, HOR-2240) this version couldn't read, kept aside (`kept`) or not. */
export function unreadableHeroNote(hero: string, kept: boolean): SaveNote {
  return {
    title: 'A hero could not be read',
    text: kept
      ? `Your ${hero} is not one this version can start, so the class starts at level 1 for now. The saved hero is kept aside, untouched, and comes back once a version can read it.`
      : `Your ${hero} is not one this version can start, and storage would not keep a copy aside. Send a REPORT, please.`,
  };
}

/** The main menu's popup for a retired copy of a hero (HOR-2240) this version couldn't read, kept aside (`kept`) or not. */
export function unreadableCopyNote(hero: string, kept: boolean): SaveNote {
  return {
    title: 'A retired hero could not be read',
    text: kept
      ? `A retired ${hero} is not one this version can read, so Akara does not list that hero for now. The hero is kept aside, untouched, and comes back once a version can read it.`
      : `A retired ${hero} is not one this version can read, and storage would not keep a copy aside. Send a REPORT, please.`,
  };
}

/** The main menu's popup for a hero or a retired copy kept aside by an older version, back in the save (HOR-2240). */
export function recoveredHeroNote(hero: string): SaveNote {
  const text = /^[AEIOU]/.test(hero)
    ? `An ${hero} kept aside by an older version is back now: your hero, or retired at Akara.`
    : `A ${hero} kept aside by an older version is back now: your hero, or retired at Akara.`;
  return { title: 'Back in your save', text };
}

export function recoveredRunNote(hero: string): SaveNote {
  return { title: 'Back in your save', text: `The ${hero}'s saved run was kept aside by an older version, and is back now: CONTINUE plays it.` };
}

/** The main menu's popup for a saved run that failed as it loaded (Game.resumeRun): it stays saved. */
export const RESUME_FAILED_NOTE: SaveNote = {
  title: 'Your saved run could not be started',
  text: 'Something went wrong as it loaded. It is still saved: try CONTINUE again. If it fails again, send a REPORT.',
};

/** The Esc menu's popup as SAVE AND EXIT GAME is pressed with nothing saved: a fresh run's Act I at level 1 (HOR-765). */
export const ACT_ONE_NOTE: SaveNote = {
  title: 'This run is not saved',
  text: 'Act I is not saved: your next run starts anew. Your items and gold are kept.',
};

/** For tests: the page as it opened. */
export function resetSaveTrouble() {
  roomSteps.length = 0;
  writable = true;
  refusalNoted = false;
  pending.clear();
  told.clear();
}
