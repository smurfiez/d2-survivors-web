// The Hellforge's hover says what a god tier makes of the item (HOR-8204): "double every temper" read as doubling the
// stat, and a player who saw +3 to All Skills become +5 (a base +1 and 2 tempers made 4) took it for a bug.
import { expect, test } from 'vitest';
import { anvilView } from '../src/game/forgeView.ts';
import type { Item } from '../src/game/items.ts';

const rare: Item = { id: 'r', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }, { stat: 'cannotBeFrozen', value: 1 }] };

test('the Hellforge, open, words each tempered line as a god tier leaves it, its tempers doubled and not its value', () => {
  const now = anvilView({ ...rare, forge: { t: { m0: 10 } } }, 3);
  const doubled = anvilView({ ...rare, forge: { t: { m0: 20 } } }, 3);
  expect(now.hellforge.open).toBe(true);
  expect(now.hellforge.doubled).toEqual([doubled.lines[0].text]);
  // Not the stat doubled: 15 and 10 tempers' worth is less than twice the line as it reads.
  expect(doubled.lines[0].text).not.toBe(`+${2 * Number(now.lines[0].text.match(/\d+/)![0])} to Strength`);
});

test('shut, it previews nothing', () => {
  expect(anvilView({ ...rare, forge: { t: { m0: 1 } } }, 3).hellforge.doubled).toEqual([]);
});
