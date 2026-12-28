// AUTO SELL's sale (HOR-1265): gear walked onto that the LOOT FILTER sells (HOR-1641, lootFilter.ts, which took over
// Options' AUTO SELL line and its setting) goes to Charsi the moment the hero walks onto it, for her price (meta.ts
// charsiPays, her Sell Price ranks with it), instead of taking a cell. D2 has no auto-sell; a survivors run walks over
// most of an act's drops, and a sale still pays for each, so the owner chose this (23 Oct). Game.ts sells; this is how a
// burst of sales is said.
import { wholeNumber } from './numberText.ts';

/** How long after a sale the next one still joins its line, in ms: as long as a banner shows (notices.ts SHOW_MS). */
export const SALE_BURST_MS = 3500;
/** D2's gold sound at most this often, in ms, so a pile walked over rings once rather than at every item. */
export const SALE_SOUND_MS = 250;

/**
 * The sales of a burst said as one line, so a pile walked over doesn't flood the column (notices.ts): the first says
 * what sold and for how much, as Charsi's window does ("Sold Grim Jack for 120 gold"), and those after it within
 * SALE_BURST_MS of the last add up on the same line ("Sold 3 items for 412 gold").
 */
export class SaleTally {
  private count = 0;
  private gold = 0;
  private last = -Infinity;
  private sounded = -Infinity;

  /** A sale of `name` for `price` at `now` (ms): the line to show now, and whether D2's gold sound plays with it. */
  add(name: string, price: number, now: number): { text: string; sound: boolean } {
    if (now - this.last > SALE_BURST_MS) {
      this.count = 0;
      this.gold = 0;
    }
    this.count++;
    this.gold += price;
    this.last = now;
    const sound = now - this.sounded >= SALE_SOUND_MS;
    if (sound) this.sounded = now;
    return { text: this.count === 1 ? `Sold ${name} for ${wholeNumber(price)} gold` : `Sold ${this.count} items for ${wholeNumber(this.gold)} gold`, sound };
  }
}
