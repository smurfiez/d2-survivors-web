import { isKey } from './keys.ts';

/** The keydown being dispatched now, or the last one: noted as its dispatch begins (watchKeydowns). */
let lastKeydown: object | null = null;
let watching = false;

/**
 * Notes each keydown before any screen hears it: a capture listener on the window runs ahead of every listener the
 * window's keydowns bubble to, whatever order they were added in. Once, however many screens ask.
 */
export function watchKeydowns() {
  if (watching) return;
  watching = true;
  globalThis.addEventListener?.('keydown', (e) => (lastKeydown = e), true);
}

/** The keydown whose listeners run now (or the last one, long done, which never comes again). */
export const currentKeydown = () => lastKeydown;

/**
 * The keys of whichever HUD screen is open (hud.ts). The key that opens the screen isn't its own. Without that, a key
 * that opens the screen also lands on it: D2's front end hears a keydown before the HUD does (its listener is added
 * first). So Enter on the death screen's CHARSI'S WARES opened her window, and the same Enter then pressed that
 * window's New Run (HOR-1399). The front end's Surface skips the key that opened it in the same way.
 *
 * It knows that key by the event itself, the keydown being dispatched as the screen opened, never by its timeStamp:
 * Windows stamps a key on its message clock, which can run seconds behind the page's performance.now(), and every key
 * read as pressed before its screen opened (HOR-8385: Esc never closed D2's menu, nor C the character screen; the
 * headless harness's own clock did the same on 23 Oct).
 */
export class KeyRoute {
  private handler: ((e: KeyboardEvent) => void) | null = null;
  private openedBy: object | null = null;
  private current: () => object | null;

  constructor(current: () => object | null = currentKeydown) {
    this.current = current;
    watchKeydowns();
  }

  open(handler: (e: KeyboardEvent) => void) {
    this.handler = handler;
    this.openedBy = this.current();
  }

  close() {
    this.handler = null;
  }

  /** Hands a keydown to the open screen, unless it's a repeat or the very key that opened it. */
  key(e: Pick<KeyboardEvent, 'repeat'>) {
    if (!this.handler || e.repeat || e === this.openedBy) return;
    this.handler(e as KeyboardEvent);
  }
}

/**
 * D2's Space (HOR-3379): every open panel shuts at once, its "clear screen": the inventory and the character screen, the
 * skill tree, the Quest Log, a trade window, the waypoint, a camp person's menu, the leaderboard's book. Space did
 * nothing in a run or the camp before it. The death and victory screen keeps its own Space (another run), and the
 * level-up cards and the Esc menu aren't panels. Space unless Options' KEYBOARD rebinds CLEAR SCREEN (HOR-5672).
 */
export const clearsScreen = (e: Pick<KeyboardEvent, 'code'>) => isKey(e, 'clear');

/** How long after the level-up's cards close the belt's 1-4 drink nothing, in ms (HOR-3640). */
export const CARDS_BELT_REST_MS = 500;

/**
 * The belt's keys just after the level-up's cards close (HOR-3640): the cards take 1-3 (or 1-4) for their picks, and a
 * key pressed twice in a hurry, or a press meant for the cards a moment before they shut, drank a potion once they'd
 * gone. For CARDS_BELT_REST_MS after they close a belt key drinks nothing; from then on the belt is instant, as D2's.
 * A key held through the close only repeats, which never drinks (Game.ts). The pad's D-pad presses the same keys
 * (padControl.ts), so its potions rest too.
 */
export class CardsRest {
  private closedAt = -Infinity;
  private now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  /** The cards have just closed: a pick or a skip. */
  closed() {
    this.closedAt = this.now();
  }

  /** Whether a belt key pressed now drinks: by the page's clock, not the key's timeStamp (KeyRoute, HOR-8385). */
  lets() {
    return this.now() - this.closedAt >= CARDS_BELT_REST_MS;
  }
}

/** How long the level-up's cards take nothing after they appear, in ms (HOR-77, HOR-3652). */
export const CARD_GRACE_MS = 1200;

/**
 * The level-up's grace (HOR-3652): players tap, click and press all the time to walk, drink and cast, so a press meant
 * for the run took a card. For CARD_GRACE_MS after the cards appear (or are redrawn by a reroll or a banish) nothing
 * picks: a click counts only from a press that began after it (the pad's South presses as a pointer does, padFocus.ts),
 * and a key only one pressed after it, so a belt key (1-4, the cards' 1-3) mashed through the opening drinks nothing
 * and picks nothing. A press already held as they appeared never counts: its pointerdown came first, and a held key
 * only repeats (KeyRoute). The cards fade in over the grace (style.css `card-grace`). It was 600 ms for a click and
 * nothing for a key: a phone player tapping non-stop still landed a fresh tap on a card.
 */
export class CardGrace {
  private openedAt = -Infinity;
  private armed = true;
  private now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  /** The cards have just appeared, or been redrawn. */
  open() {
    this.openedAt = this.now();
    this.armed = false;
  }

  /** A pointer went down anywhere (a capture listener, ahead of the view taking it to walk). */
  press() {
    if (this.over()) this.armed = true;
  }

  /** Whether a click now picks: one from a press that began after the grace. */
  click() {
    return this.armed;
  }

  /** Whether a key pressed now picks: by the page's clock, not the key's timeStamp (KeyRoute, HOR-8385). */
  key() {
    return this.over();
  }

  private over() {
    return this.now() - this.openedAt >= CARD_GRACE_MS;
  }
}
