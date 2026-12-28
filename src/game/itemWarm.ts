import type { ItemIcon } from './itemArt.ts';
import { socketFill, type Item } from './items.ts';
import { itemFault } from './saveCheck.ts';

/**
 * What the inventory and the NPC windows draw for an item, made ready before they open (HOR-7961): its picture loaded,
 * decoded and held, and its legitimacy (saveCheck.ts itemFault) worked out, in the page's idle time as the hero comes by
 * the item (a run's start, the camp, a pickup), not as the screen opens.
 *
 * Opening the inventory built each item's picture as an <img> then: one the page hadn't loaded yet came from the network
 * after the panel was up (every item on a run's first open, a pickup's on the next), so the panel showed its tiles
 * empty and filled them in, and the first check of each item's rolls (about 1 ms each on a cloud VM) held the open up.
 * A picture held here is in the browser's memory cache, so the screen's <img> of it is complete as it's made, drawn in
 * the panel's first frame. What a screen shows is still worked out as it opens (itemIcon, itemFault): only the work is
 * done ahead, never the answer, so an item moved, sold, socketed or upgraded shows as it is now.
 */

/** How many item pictures are held, the latest asked for: about 2-6 KB decoded each (28 px a cell). */
export const KEEP_ICONS = 400;

/**
 * How long the checks wait for the page to be idle, and how long they then take at most at once: on a page busy every
 * frame (a cloud VM's software WebGL), waiting for idle time alone checked one item every 2 s.
 */
export const IDLE_WAIT_MS = 500;
export const IDLE_SLICE_MS = 4;

/** The pictures an item shows: its own, and its sockets' (D2's empty socket, a jewel's, a runeword's runes). */
export interface WarmArt {
  icon: (item: Item) => ItemIcon | null;
  socket: ItemIcon | null;
  rune: (rune: string) => ItemIcon | null;
}

/** What the warmer needs from the page; tests stand in for it, and Node (the balance harness) has none. */
export interface WarmPage {
  /** Loads and decodes the picture at `url`, returning what holds it in the browser's cache. */
  load: (url: string) => unknown;
  /** Runs `work` when the page is idle, given how long it may take (ms). */
  idle: (work: (left: () => number) => void) => void;
  /** An item's check (saveCheck.ts itemFault). */
  check: (item: Item) => void;
}

export function browserPage(): WarmPage | null {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  return {
    load: (url) => {
      const image = new Image();
      image.decoding = 'async';
      image.src = url;
      // Decoded now, off the screen's open; one that fails is shown by the screen as it always was (its name).
      image.decode().catch(() => {});
      return image;
    },
    idle: (work) => {
      // A slice of IDLE_SLICE_MS when the page is never idle (a busy frame after frame) and the wait ran out.
      const slice = () => {
        const end = performance.now() + IDLE_SLICE_MS;
        work(() => end - performance.now());
      };
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback((deadline) => (deadline.didTimeout ? slice() : work(() => deadline.timeRemaining())), { timeout: IDLE_WAIT_MS });
      } else setTimeout(slice, 50);
    },
    check: (item) => void itemFault(item),
  };
}

/** The pictures an item draws in a grid, its sockets' with them. */
export function iconsOf(item: Item, art: WarmArt): ItemIcon[] {
  const out: ItemIcon[] = [];
  const own = art.icon(item);
  if (own) out.push(own);
  for (const fill of socketFill(item)) {
    const icon = 'rune' in fill ? art.rune(fill.rune) : fill.jewel ? art.icon(fill.jewel) : art.socket;
    if (icon) out.push(icon);
  }
  return out;
}

export class ItemWarmer {
  /** The pictures held, by URL, the latest asked for last. */
  readonly held = new Map<string, unknown>();
  private queue: Item[] = [];
  private queued = new WeakSet<Item>();
  private waiting = false;
  private readonly page: WarmPage | null;
  private readonly keep: number;

  constructor(page: WarmPage | null, keep = KEEP_ICONS) {
    this.page = page;
    this.keep = keep;
  }

  /** Holds each item's pictures at once and checks each in idle time; nothing without a page. */
  warm(items: Iterable<Item | null | undefined>, art: WarmArt | null) {
    const page = this.page;
    if (!page) return;
    for (const item of items) {
      if (!item) continue;
      if (art) for (const icon of iconsOf(item, art)) this.hold(icon.url);
      if (this.queued.has(item)) continue;
      this.queued.add(item);
      this.queue.push(item);
    }
    this.schedule();
  }

  /** Holds the picture at `url`: loaded and decoded once, kept among the latest KEEP_ICONS. */
  hold(url: string) {
    const page = this.page;
    if (!page) return;
    const known = this.held.get(url);
    this.held.delete(url);
    this.held.set(url, known ?? page.load(url));
    while (this.held.size > this.keep) this.held.delete(this.held.keys().next().value!);
  }

  /** Items still to check. */
  get pending() {
    return this.queue.length;
  }

  private schedule() {
    const page = this.page;
    if (!page || this.waiting || !this.queue.length) return;
    this.waiting = true;
    page.idle((left) => {
      this.waiting = false;
      // At least one each time, so a page never idle long still gets through them.
      do {
        const item = this.queue.shift()!;
        // Asked again once checked: a later warm of it (changed since) checks it again; itemFault keeps what's the same.
        this.queued.delete(item);
        page.check(item);
      } while (this.queue.length && left() > 2);
      this.schedule();
    });
  }
}

/** The page's warmer: none in Node. */
export const itemWarmer = new ItemWarmer(browserPage());
