// How Charsi's window words an upgrade's rank, both the D2 store panel (d2screens.ts) and the plain card (hud.ts).
import type { WareView } from './hud.ts';

/** An upgrade's rank as her window writes it: "6 / 10", or past the maximum "10 + 7" (HOR-380). */
export function rankText(ware: WareView, gap = ' ') {
  return ware.endless?.extra ? `${ware.rank}${gap}+${gap}${ware.endless.extra}` : `${ware.rank}${gap}/${gap}${ware.maxRank}`;
}

/**
 * The ranks past an upgrade's maximum (HOR-380), a line per paragraph: the ware's whole bonus, its maximum's ranks and
 * those past it together (HOR-2072), and what those past it give (none of either before the first), and what the next
 * gives (none past the last).
 */
export function endlessLines(ware: WareView): { whole: string[]; total: string[]; next: string[] } {
  const lines = (text: string | null | undefined) => (text ? text.split('\n') : []);
  return { whole: lines(ware.endless?.whole), total: lines(ware.endless?.total), next: lines(ware.endless?.next) };
}

/**
 * A small gain as her box writes it: two decimals under 1, one under 10, whole past that. The website's run page writes
 * a mercenary's wares with it too (HOR-4801), from the record's unrounded numbers.
 */
export function shortNumber(n: number) {
  return String(Number(n.toFixed(n < 1 ? 2 : n < 10 ? 1 : 0)));
}

/** An upgrade with no rank left to buy: at its maximum and with none past it. */
export const rankMaxed = (ware: WareView) => !ware.item && ware.rank >= ware.maxRank && !ware.endless?.next;

/** What the gamble's Reroll does (HOR-2351), on its hover box and the plain card's row. */
export const REROLL_LINE = 'Other items to gamble on, free';
