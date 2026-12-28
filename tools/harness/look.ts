/**
 * The smoke gate's judgment of a look at the run in play (tools/smoke.ts inPlay, HOR-553), apart from the page so a
 * test can read it.
 */

/**
 * A look at the run in play (the smoke gate's inPlay, HOR-553): the frames the page drew in the look and the game
 * seconds that passed, and the part of it the run spent in play (between two frames that both found it playing).
 */
export interface Look {
  /** The game's state as the HUD was read, just before the look. */
  hudState: string;
  /** The look's length, ms. */
  ms: number;
  frames: number;
  /** null outside a run. */
  time: number | null;
  play: { ms: number; time: number };
  /** The game's state just after the look, where read: a level-up card that opened as it ended says why time stood. */
  after?: string;
}

/**
 * What a look shows: 'again' when a level-up card (or any screen) held the run for most of it, as one that comes after
 * the act change does, card after card; so it's taken and the look made again. Otherwise what's wrong: too few frames,
 * or game time standing still while the run was in play, which is a frozen game.
 */
export function judgeLook(look: Look): 'again' | string[] {
  // Fewer than 3 frames is a page that stopped drawing, whatever was on screen.
  if (look.frames < 3) return [`${look.frames} frames in ${(look.ms / 1000).toFixed(1)} s`];
  if (look.hudState !== 'playing' || look.play.ms < look.ms / 2) return 'again';
  if (look.time === null || look.play.time > 0) return [];
  // Time held while a level-up came due and its card opened at the look's end (a god-mode Druid at ?speed=6, 18 Nov:
  // "first card: game time stood still (then: levelUp)" on the beta update's gate 1d): a card, not a frozen game.
  return look.after === 'levelUp' ? 'again' : ['game time stood still'];
}

/** A smoke step as the gate times it: its name, its seconds, and what they were spent on, where the gate says. */
export type Step = [name: string, seconds: number, note?: string];

/**
 * An act change's or CONTINUE's note (HOR-3293): how long the loading screen held the run, apart from the cards taken
 * after it. A god-mode Druid at ?speed=6 levels ten times in Act II's first seconds, his summons farming it, and the
 * step's 16-18 s (against the Amazon's 4-6 s) read as a slow loading screen, where his screen lifted in 1.9 s as hers.
 */
export function screenNote(screen: number, cards: number) {
  return `screen ${screen.toFixed(1)}s${cards ? `, ${cards} card${cards === 1 ? '' : 's'} after` : ''}`;
}

/** A run's steps, one line: each with its seconds, and its note in brackets. */
export function stepLine(steps: readonly Step[]) {
  return steps.map(([name, s, note]) => `${name} ${s.toFixed(0)}s${note ? ` (${note})` : ''}`).join(', ');
}

/** The most of one wait the run may stand behind level-up cards and have it given back (CardWait): 2 minutes. */
export const CARDS_MOST_MS = 120_000;

/**
 * A wait's deadline that the run's time behind level-up cards doesn't use up (HOR-7934): every ms the run stood at a
 * card, the cards' grace refusing its key included, is given back, CARDS_MOST_MS at most a wait, so one whose card never
 * takes a key still fails. Before, each card a key took gave back 1.5 s (HOR-2136: its grace, keyRoute.ts
 * CARD_GRACE_MS, and a press), and nothing for a press the grace refused or a slow one on a loaded Mac: on 14 Nov an
 * Amazon's cards at the Cairn Stones used up a stone's 10 s with the run standing still behind them ("stone 2 never lit
 * (then: levelUp ...)") and stopped the candidate's gate.
 */
export class CardWait {
  private end: number;
  private given = 0;
  private readonly now: () => number;

  constructor(ms: number, now: () => number = () => Date.now()) {
    this.now = now;
    this.end = now() + ms;
  }

  /** The run stood at a card from `from` till now: that time given back. */
  stood(from: number) {
    const t = Math.max(0, Math.min(this.now() - from, CARDS_MOST_MS - this.given));
    this.given += t;
    this.end += t;
  }

  /** Whether the wait's time, its cards' apart, has run out. */
  get over() {
    return this.now() > this.end;
  }
}

/** How long a HUD read in play waits for the HUD a card just uncovered (hudSettling): a few frames' worth. */
export const HUD_SETTLE_MS = 1000;

/**
 * A HUD read just as a level-up card closed (HOR-7934): the game is in play already, and the HUD's `covered` (the
 * card's screen over it, d2hud.ts) comes off at its next frame's update. Read between the two, a druid on his way to
 * Act V failed "#hud none" with nothing wrong. Read again till it's settled, HUD_SETTLE_MS at most: a HUD still unseen
 * in play then is one.
 */
export const hudSettling = (s: { state: string; hud: string; ctrlpnl: string }) => s.state === 'playing' && (s.hud !== 'visible' || s.ctrlpnl !== 'visible');
