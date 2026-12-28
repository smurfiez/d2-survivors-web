// D2's menu over a person in town (HOR-1127, Akara's): a few lines in white over a dark box above her, the one under the
// pointer in D2's gold, Cancel last, as D2 lists Talk, Trade and Cancel over an NPC clicked on. Each line may have one
// small line under it (what it costs). Drawn in D2's own fonts (d2hud.ts canvas).
import { TOUCH } from './config.ts';
import type { D2Hud } from './d2hud.ts';
import { pressedHere } from './tapGuard.ts';
import type { TextColor } from './ui.ts';

export interface NpcMenuRow {
  label: string;
  /** One small line under it, in its colour: a price, a level. */
  note?: { text: string; color: TextColor };
  /** More small lines under that one (Akara's start over: what it keeps, and the glow). */
  more?: { text: string; color: TextColor }[];
  /** Greyed and not to be taken (too little gold). */
  disabled?: boolean;
  run: () => void;
}

/**
 * Fills `menu` with `rows` and Cancel, its foot centred at the page point `at`; over them, `heading`'s lines where it
 * has some (the letter to Diablo's words, HOR-9204), to read, not to take.
 */
export function drawNpcMenu(hud: D2Hud, menu: HTMLElement, at: { x: number; y: number }, rows: NpcMenuRow[], cancel: () => void, heading: { text: string; color: TextColor }[] = []) {
  menu.style.left = `${Math.round(at.x)}px`;
  menu.style.top = `${Math.round(at.y)}px`;
  const line = (row: NpcMenuRow) => {
    const button = document.createElement('button');
    button.className = `npc-line${row.disabled ? ' disabled' : ''}`;
    button.disabled = !!row.disabled;
    const white = hud.canvas(row.label, 'font16', row.disabled ? 'grey' : 'white');
    white.classList.add('npc-white');
    const gold = hud.canvas(row.label, 'font16', 'gold');
    gold.classList.add('npc-gold');
    button.append(white, gold);
    for (const small of [...(row.note ? [row.note] : []), ...(row.more ?? [])]) {
      const note = hud.canvas(small.text, 'font8', small.color);
      note.classList.add('npc-note');
      button.append(note);
    }
    button.setAttribute('aria-label', [row.label, row.note?.text, ...(row.more ?? []).map((m) => m.text)].filter(Boolean).join(': '));
    // The tap on the person that drew this menu lands on its line too on a phone (HOR-2625): only a press on it counts.
    const mine = pressedHere(button);
    button.onclick = (e) => {
      e.stopPropagation();
      if (mine(e) && !row.disabled) row.run();
    };
    return button;
  };
  // Its lines together, apart from the rows under them.
  const head = document.createElement('div');
  head.className = 'npc-heading';
  head.append(...heading.map(({ text, color }) => hud.canvas(text, 'font16', color)));
  menu.replaceChildren(...(heading.length ? [head] : []), ...rows.map(line), line({ label: 'Cancel', run: cancel }));
}

/** A line's second-click ask (a reset can't be taken back): "Click again to reset". */
export const AGAIN = TOUCH ? 'Tap again to reset' : 'Click again to reset';
/** Kashya's (HOR-1680): a new hire of a type the class keeps replaces that one. */
export const AGAIN_HIRE = TOUCH ? 'Tap again to hire' : 'Click again to hire';
