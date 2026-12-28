// A run's end, the parts with no screen in them: what Baal's floor gives as his portal takes the hero, and its line.
import type { Item } from './items.ts';
import { RARITY_COLORS, type TextColor } from './ui.ts';

/** What came off Baal's floor as his portal took the hero (Game.ts collectFloorLoot). */
export interface Gathered<T> {
  gold: number;
  /**
   * The chests still lying there, an act boss's true (HOR-886): the run opens them into Baal's haul, as the portal
   * carries an act's unopened ones into the next (pickups.ts sweepFloor), so a chest the hero didn't reach isn't lost.
   */
  chests: boolean[];
  /** The pickups that left the floor. */
  gone: T[];
}

/**
 * Baal's floor as his portal takes the hero: his gold and the chests still lying there, wherever they lie (HOR-857), the
 * chests gathered to be opened (HOR-886). His gear and the rest stay where they fell (HOR-1238), as through every act's
 * portal (pickups.ts sweepFloor): the portal waits for her, so she picks up what she wants before she walks in. Its
 * keys, organs and essences are picked up before this (pickups.ts takeEndLoot, HOR-6887); no other gear.
 */
export function gatherFloor<T extends { kind: string; value: number; dead: boolean }>(pickups: T[]): Gathered<T> {
  const gathered: Gathered<T> = { gold: 0, chests: [], gone: [] };
  for (const p of pickups) {
    if (p.dead) continue;
    if (p.kind === 'gold') gathered.gold += p.value;
    // The Siege's golden boon chest (HOR-8746, pickups.ts BOON_CHEST, value 2) is no chest of Baal's to open: it stays.
    else if (p.kind === 'chest' && p.value !== 2) gathered.chests.push(p.value > 0);
    else continue;
    gathered.gone.push(p);
  }
  return gathered;
}

/** One run of text in a line of several colours. */
export interface TextPart {
  text: string;
  color: TextColor;
}

/** How many of the chests' gains are named before "and N more". */
const TAKEN_NAMED = 6;
/**
 * And the letters they may take between them: six evolutions ("Frozen Armor evolved into Shiver Armor") wrapped to
 * five rows and pushed the end screen's menu, its keys and REPORT onto the belt (HOR-8682). About two rows' worth.
 */
const TAKEN_LETTERS = 130;

/** `label`, then each of `names` in its colour, comma between, the last with a full stop; past `named` (or the letters) "and N more.". */
function listParts(names: TextPart[], named: number, label: string): TextPart[] | null {
  if (names.length === 0) return null;
  const parts: TextPart[] = [{ text: label, color: 'white' }];
  // As many as fit the letters, one at least.
  let count = 0;
  let letters = 0;
  for (const name of names.slice(0, named)) {
    letters += name.text.length + 2;
    if (count > 0 && letters > TAKEN_LETTERS) break;
    count++;
  }
  const shown = names.slice(0, count);
  shown.forEach((name, i) => {
    const last = i === shown.length - 1 && names.length <= shown.length;
    // An evolution's card line ends in "!" (upgrades.ts): in a list it reads "!," (HOR-8682), so the list drops it.
    const text = name.text.replace(/!$/, '');
    parts.push({ text: last ? `${text}.` : `${text}, `, color: name.color });
  });
  if (names.length > shown.length) parts.push({ text: `and ${names.length - shown.length} more.`, color: 'white' });
  return parts;
}

/**
 * What the chests opened as Baal fell gave (HOR-886), as the haul's line names gear: "From the chests: " and each level
 * or evolution in its card's colour. Their gold goes with the run's, unnamed. Null when there were none.
 */
export function chestParts(lines: { text: string; rarity: Item['rarity'] }[], named = TAKEN_NAMED): TextPart[] | null {
  const gains = lines.filter((line) => !/^\d+ gold$/.test(line.text));
  return listParts(gains.map((line) => ({ text: line.text, color: RARITY_COLORS[line.rarity] })), named, 'From the chests: ');
}

/**
 * Lays a line's parts out in rows no wider than `maxWidth`, breaking only between parts (a name is never split): the
 * indices of the parts on each row. A part wider than the row has one to itself.
 */
export function flowParts(widths: number[], maxWidth: number): number[][] {
  const rows: number[][] = [];
  let row: number[] = [];
  let used = 0;
  widths.forEach((width, i) => {
    if (row.length > 0 && used + width > maxWidth) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push(i);
    used += width;
  });
  if (row.length > 0) rows.push(row);
  return rows;
}

/**
 * What Baal's floor gave, as one line: what its chests gave (HOR-886). Its gear stays on the floor (HOR-1238), so none
 * is named: what she picked up she has.
 */
export function gatheredParts(gathered: { opened?: { text: string; rarity: Item['rarity'] }[] }, named = TAKEN_NAMED): TextPart[] | null {
  return chestParts(gathered.opened ?? [], named);
}
