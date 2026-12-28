/**
 * A panel's text canvases kept from one draw to its next (HOR-7961): a draw that prints a line the last one printed, in
 * the same font, colour and options, takes the canvas the last one drew instead of drawing it again.
 *
 * The stats panel (d2hud.ts characterStats) is drawn afresh each time the character screen or a trade window opens,
 * and as an item's preview comes and goes under the mouse: some 40 canvases of D2's font, each a getContext, an
 * ImageData and a putImageData, the most of the panel's time though nearly all show what they showed. A changed line
 * (a value that went up, another language, the pad's buttons for the keys) has another key, so it's drawn new.
 *
 * Only a draw takes from the last draw, each canvas at most once in a draw, and only one the panel no longer shows or
 * that's still in it (`owns`): one moved elsewhere since is left where it is.
 */
export class TextRecycler<T extends { isConnected: boolean }> {
  private last = new Map<string, T[]>();
  private next: Map<string, T[]> | null = null;
  private readonly owns: (node: T) => boolean;

  constructor(owns: (node: T) => boolean) {
    this.owns = owns;
  }

  /** Runs one draw of the panel: the canvases it takes are the next draw's to reuse, the rest let go of. */
  draw<R>(body: () => R): R {
    // A draw inside a draw (a page turned as it draws) is the same draw.
    if (this.next) return body();
    this.next = new Map();
    try {
      return body();
    } finally {
      this.last = this.next;
      this.next = null;
    }
  }

  /** The canvas for `key`: the last draw's, or `make`'s. */
  take(key: string, make: () => T): T {
    const next = this.next;
    if (!next) return make();
    const pool = this.last.get(key);
    let node: T | undefined;
    while (pool?.length && !node) {
      const kept = pool.shift()!;
      if (!kept.isConnected || this.owns(kept)) node = kept;
    }
    node ??= make();
    const list = next.get(key);
    if (list) list.push(node);
    else next.set(key, [node]);
    return node;
  }
}
