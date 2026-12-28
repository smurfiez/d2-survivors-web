// tools/item-stats.ts extractItemStats over a few hand-written table rows (HOR-5632, HOR-5125): no install, no strings.
import type { ItemStatData } from '../src/game/itemStats.ts';
import { extractItemStats } from '../tools/item-stats.ts';
import type { Context } from '../tools/lib.ts';

/** What extractItemStats writes from `tables` (a table's lower-case name → its rows) for these uniques and set items. */
export function extracted(tables: Record<string, Record<string, string>[]>, uniques: Record<string, [string, string]> = {}, setItems: Record<string, [string, string]> = {}): ItemStatData {
  let written: unknown;
  const ctx = {
    archives: { read: () => null, has: () => false, close: () => {} },
    readTable: (path: string) => tables[/([^\\]+)\.txt$/.exec(path)![1].toLowerCase()] ?? [],
    writeManifest: (_: string, data: unknown) => {
      written = data;
    },
  } as unknown as Context;
  extractItemStats(ctx, uniques, {}, setItems);
  return written as ItemStatData;
}
