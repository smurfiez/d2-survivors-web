// The Dark Wanderer's switch between the two saves (HOR-3538, docs/design/2026-10-26-hardcore.md "The switch: the Dark
// Wanderer"): what his menu says, D2's white lines over his head as over any of the camp's people (npcMenu.ts): the
// other mode's name ("Hardcore" in Softcore's camp, "Softcore" in Hardcore's), then Cancel. He has no lines of his own,
// as Marius speaks for him in D2's films. Going to Hardcore asks a second click first, its warning in red (npcMenu.ts
// AGAIN's way), the first time a player goes there and, on Safari outside a Home Screen app, every time
// (modeSwitch.ts hardcoreWarning). Then he walks off north-west into the dark in his one walk (WANDERER_WALK), the camp
// fades, and the switch reloads into the other camp (Game.switchMode). Pure but for whether Hardcore's save is stored.
import { TOUCH } from './config.ts';
import { otherMode, saveKeys, type SaveMode } from './saveMode.ts';

/** Each save as his menu names it. */
export const MODE_NAMES: Record<SaveMode, string> = { softcore: 'Softcore', hardcore: 'Hardcore' };

/**
 * The warning the first time to Hardcore (the owner's words, 26 Oct), over the second click: "Hardcore: a hero who dies
 * is dead for good, with all she wears and carries. Your Softcore heroes, gold and stash stay as they are. Nothing
 * crosses between the two." A line each, as D2's small lines under a menu's are.
 */
export const HARDCORE_WARNING = [
  'Hardcore: a hero who dies is dead for good,',
  'with everything worn and carried.',
  'Your Softcore heroes, gold and stash stay as they are.',
  'Nothing crosses between the two.',
];

/** His line's second-click ask, over the warning, as Akara's and Kashya's are (npcMenu.ts AGAIN). */
export const AGAIN_MODE = TOUCH ? 'Tap again to go' : 'Click again to go';

/** How long he walks off before the camp fades, and how long the fade takes (seconds). */
export const WANDERER_WALK = 1.4;
export const WANDERER_FADE = 0.7;

/** Whether this browser holds a Hardcore save: a player who has been to Hardcore once isn't warned again. */
export function hardcoreBeenTo(): boolean {
  try {
    return localStorage.getItem(saveKeys('hardcore').save) !== null;
  } catch {
    return false;
  }
}

/** His menu's one line in `here`'s camp: the other save, and the warning its second click is asked under, if any. */
export interface WandererLine {
  to: SaveMode;
  label: string;
  /** The lines in red over a second click, or none: one click takes it. */
  warning: string[];
}

/**
 * His line in `here`'s camp: Hardcore's in Softcore's, warned the first time (`beenTo`: a Hardcore save is stored) and
 * on Safari outside a Home Screen app (`safari`: modeSwitch.ts hardcoreWarning, a sentence a line); Softcore's in
 * Hardcore's, never warned.
 */
export function wandererLine(here: SaveMode, { beenTo, safari }: { beenTo: boolean; safari: string | null }): WandererLine {
  const to = otherMode(here);
  const warning = to === 'hardcore' ? [...(beenTo ? [] : HARDCORE_WARNING), ...(safari ? sentences(safari) : [])] : [];
  return { to, label: MODE_NAMES[to], warning };
}

/** A paragraph a sentence a line. */
const sentences = (text: string) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text];
