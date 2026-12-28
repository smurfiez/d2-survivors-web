import type { Rarity } from './upgrades.ts';

/**
 * The centre-screen messages in one column (HOR-156), so two never draw over each other: banners (elites arriving,
 * gear found, refusals, the portal), a chest's haul and the hero's overhead messages (shrines).
 *
 * The newest sits at the foot of the column, just above the hero's head where D2 prints overhead text, and pushes the
 * older ones up, dimmed. D2 prints one such message at a time; the column holds a few (MAX_SHOWN), and its box
 * (style.css) is all the room it has: past either, the oldest of the least important messages goes first, so an
 * elite's arrival outlasts a refusal. When a burst comes in, what was already up stays only a moment longer
 * (CROWDED_MS). A message already showing comes back as the newest instead of twice, and messages sharing a key (the
 * portal's countdown, the elites' arrivals) replace each other. A held message (online play's update warning) is never
 * cut short and goes last: in a busy run the loot and elites after it cut its 3.5 s to 1.5 s and dropped it first (the
 * warning unseen on the beta, 12 Nov).
 *
 * The act's title card owns the centre while it shows: the column hangs from its last line instead, its lines in
 * D2's smaller fonts, until the card fades. Once the act boss is down, its portal and loot lie where it fell, by the
 * hero (`clearOf`): the column moves out of their way, hanging from its top under the monster bar, or, while they lie
 * above the hero, from just under the hero's feet.
 */
export type NoticeTone = Rarity | 'overhead';

export interface NoticeLine {
  text: string;
  tone: NoticeTone;
  /** A chest's haul: D2's small font, one line per find. */
  small?: boolean;
}

export interface NoticeOptions {
  /** Messages with the same key replace each other (the portal's countdown); by default the text itself. */
  key?: string;
  /** How long it shows, in ms. */
  ms?: number;
  /**
   * Shows its whole time, however many messages come after it, and goes last when the column is full: what the player
   * must read whatever else is happening (online play's update warning, HOR-7716).
   */
  hold?: boolean;
}

/** Draws one line: `compact` under the act's title card, where room is short. */
export type DrawNotice = (line: NoticeLine, compact: boolean) => HTMLElement;

/** Where on screen a thing the column keeps clear of lies, from the hero: above its head, or level with it or below. */
export type ClearOf = 'above' | 'below';

const SHOW_MS = 3500;
/** The most messages up at once (a chest's haul is one): past it the oldest of the least important goes. */
const MAX_SHOWN = 3;
/** What's already up when another message comes stays at most this much longer, so a burst doesn't stack. */
const CROWDED_MS = 1500;
/** The fade out, as in the CSS. */
const FADE_MS = 400;
/** Between the act card's last line and the column under it. */
const CARD_GAP = 6;

interface Item {
  key: string;
  node: HTMLElement;
  timer: number;
  /** When it goes (performance.now()). */
  until: number;
  /** Which give way first when the column is full: banners in gold (elites, bosses, uniques) after the rest, held ones last. */
  rank: number;
  /** Held (NoticeOptions.hold): never cut short by the messages after it. */
  hold: boolean;
}

export class Notices {
  private root: HTMLElement;
  private draw: DrawNotice;
  private items: Item[] = [];
  /** The act's title card while it shows. */
  private card: HTMLElement | null = null;
  /** Where the act boss's portal and loot lie from the hero, while the column keeps clear of them. */
  private side: ClearOf | null = null;

  constructor(root: HTMLElement, draw: DrawNotice) {
    this.root = root;
    this.draw = draw;
    addEventListener('resize', () => this.place());
  }

  /** How the lines are drawn: D2's fonts once the HUD has them. */
  setDraw(draw: DrawNotice) {
    this.draw = draw;
  }

  push(lines: NoticeLine[], options: NoticeOptions = {}) {
    if (lines.length === 0) return;
    const key = options.key ?? lines.map((line) => line.text).join('\n');
    const same = this.items.find((item) => item.key === key);
    if (same) this.drop(same, false);
    const node = document.createElement('div');
    node.className = same ? 'notice' : 'notice entering';
    node.append(...lines.map((line) => this.draw(line, !!this.card)));
    this.root.append(node);
    const hold = !!options.hold;
    const rank = hold ? 2 : lines.some((line) => line.tone === 'unique' && !line.small) ? 1 : 0;
    const item: Item = { key, node, timer: 0, until: 0, rank, hold };
    for (const older of this.items) if (!older.hold) this.stay(older, CROWDED_MS);
    this.stay(item, options.ms ?? SHOW_MS, true);
    this.items.push(item);
    this.fit();
  }

  /** Lets `item` go in `ms`, or (unless `set`) sooner if it was due to go sooner already. */
  private stay(item: Item, ms: number, set = false) {
    const until = performance.now() + ms;
    if (!set && item.until <= until) return;
    clearTimeout(item.timer);
    item.until = until;
    item.timer = window.setTimeout(() => this.drop(item, true), ms);
  }

  /**
   * Keeps the column clear of the act boss's portal and loot: from the top of its box while they lie level with the
   * hero or below, from under the hero's feet while they lie above; null stands it on its foot over the hero again.
   */
  clearOf(side: ClearOf | null) {
    if (side === this.side) return;
    this.side = side;
    this.root.classList.toggle('from-top', side === 'below');
    this.root.classList.toggle('under-hero', side === 'above');
    this.fit();
  }

  /** Everything off at once: the act's title card is coming up, and what they said is from the act before. */
  clear() {
    for (const item of this.items) clearTimeout(item.timer);
    this.items = [];
    this.root.replaceChildren();
  }

  /** The act's title card has come up: the column hangs under it until `cardDown`. */
  cardUp(card: HTMLElement) {
    this.card = card;
    this.place();
  }

  cardDown() {
    this.card = null;
    this.place();
  }

  /** Under the card's last line while it shows, else the column's own place in the CSS. */
  private place() {
    const last = this.card?.lastElementChild;
    const parent = this.root.offsetParent as HTMLElement | null;
    if (!last || !parent) {
      this.root.classList.remove('under-card');
      this.root.style.top = '';
      this.fit();
      return;
    }
    // In the HUD's own pixels: in landscape that's D2's 800×600 frame, scaled to the screen.
    const box = parent.getBoundingClientRect();
    const scale = box.height / (parent.offsetHeight || box.height || 1);
    const top = (last.getBoundingClientRect().bottom - box.top) / scale + CARD_GAP;
    this.root.classList.add('under-card');
    this.root.style.top = `${Math.round(top)}px`;
    this.fit();
  }

  private drop(item: Item, fade: boolean) {
    clearTimeout(item.timer);
    const index = this.items.indexOf(item);
    if (index >= 0) this.items.splice(index, 1);
    if (fade) {
      item.node.classList.add('gone');
      window.setTimeout(() => item.node.remove(), FADE_MS);
    } else item.node.remove();
    this.dim();
  }

  /** Makes room: what's fading goes at once, then the oldest of the least important. The newest always shows. */
  private fit() {
    const room = this.root.clientHeight;
    for (;;) {
      const crowded = this.items.length > MAX_SHOWN;
      const over = room > 0 && this.height() > room;
      if (!crowded && !over) break;
      const going = over && this.root.querySelector('.gone');
      if (going) {
        going.remove();
        continue;
      }
      const older = this.items.slice(0, -1);
      if (older.length === 0) break;
      const least = Math.min(...older.map((item) => item.rank));
      this.drop(older.find((item) => item.rank === least)!, false);
    }
    this.dim();
  }

  private height() {
    const first = this.root.firstElementChild as HTMLElement | null;
    const last = this.root.lastElementChild as HTMLElement | null;
    return first && last ? last.offsetTop + last.offsetHeight - first.offsetTop : 0;
  }

  /** The older a message, the dimmer, as newer ones push it up. */
  private dim() {
    const n = this.items.length;
    this.items.forEach((item, i) => {
      item.node.classList.toggle('older', i < n - 1);
      item.node.classList.toggle('oldest', i < n - 2);
    });
  }
}
