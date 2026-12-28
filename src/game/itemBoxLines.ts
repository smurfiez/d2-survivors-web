// A leaderboard run's item box (HOR-2716, storage revised 24 Oct): its lines as the game words them, from the packed
// item a record keeps (src/leaderboard/pack.ts). The game's inspect panel draws its own boxes; the website loads this
// module only as a run opens (src/landing/lbItems.ts), with the hosted item tables, so its page stays small.
import { describeItem, readItem, type EquipSlot, type Item, type ItemLine, type Wearer } from './items.ts';
import type { ClassName } from './classes/kit.ts';
import { unpackItem, type PackedItem } from '../leaderboard/pack.ts';
import type { GearLine } from '../leaderboard/record.ts';

export { useItemStats } from './itemStats.ts';

/**
 * D2's colour for a line: red what she can't use, grey what does nothing here, white the base's own, blue a property;
 * a set item's green and gold (HOR-174, ItemLine.tone).
 */
export const lineColor = (line: ItemLine): GearLine['color'] =>
  line.unusable ? 'red' : line.inert ? 'grey' : line.tone === 'set' ? 'green' : line.tone === 'gold' ? 'gold' : line.implicit ? 'white' : 'blue';

/** The packed item read back as the game reads a saved one, or null when this build can't (an item it doesn't know). */
export const readPackedItem = (p: PackedItem): Item | null => readItem(unpackItem(p));

/**
 * The item's box: its name, its base under a unique's or rare's, and its lines in D2's colours, read against `cls` at
 * `level` (or `wearer`, a mercenary's Strength and Dexterity), a set item's set against the gear `worn` with it (p one
 * of them). Null when this build can't read the item.
 */
export function boxLines(
  p: PackedItem,
  cls: ClassName | undefined,
  level: number,
  wearer?: Wearer,
  worn: PackedItem[] = [],
): { name: string; base: string | null; lines: GearLine[] } | null {
  const items = worn.map(readPackedItem);
  const item = items[worn.indexOf(p)] ?? readPackedItem(p);
  if (!item) return null;
  const gear = Object.fromEntries(items.flatMap((other, i) => (other ? [[String(i), other]] : []))) as Partial<Record<EquipSlot, Item>>;
  const box = describeItem(item, cls, level, wearer, gear);
  return { name: box.name, base: box.base, lines: box.lines.map((line) => ({ text: line.text, color: lineColor(line) })) };
}
