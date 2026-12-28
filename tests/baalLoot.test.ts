// Baal's floor as his portal takes the hero (HOR-857, HOR-886, HOR-1238): his gold and the chests still lying there come
// with her, wherever they lie, the chests opened into his haul. His gear, and every other piece the floor holds, stays
// where it fell, as through every act's portal: she picks up what she wants before she walks in, and nothing from the
// floor goes into her bag or the stash (HOR-692's and HOR-857's carry-along, undone at the user's word).
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { chestParts, gatheredParts, gatherFloor } from '../src/game/ending.ts';
import type { Item } from '../src/game/items.ts';

let ids = 0;
const item = (base: string, name: string, rarity: Item['rarity']) =>
  ({ id: `i${++ids}`, base, name, rarity, type: base === 'Ring' ? 'ring' : 'body', level: 1, mods: [] }) as unknown as Item;
const pickup = (it: Item | null, extra: Partial<{ kind: string; value: number; discarded: boolean }> = {}) => ({
  item: it,
  kind: it ? 'item' : 'gold',
  value: 0,
  dead: false,
  discarded: false,
  ...extra,
});

describe("Baal's floor, as his portal takes her (HOR-1238)", () => {
  test('his gold and the chests come along; his gear and the rest stay on the floor, however much room she has', () => {
    const unique = pickup(item('Archon Plate', 'Templar’s Might', 'unique'));
    const rare = pickup(item('Ring', 'Storm Coil', 'rare'));
    const magic = pickup(item('Ring', 'Ring', 'magic'));
    const plain = pickup(item('Quilted Armor', 'Quilted Armor', 'normal'));
    const mine = pickup(item('Ring', 'Her Old Ring', 'magic'), { discarded: true });
    const gold = pickup(null, { value: 500 });
    const potion = pickup(null, { kind: 'potion' });
    const chest = pickup(null, { kind: 'chest', value: 1 });
    const floor = [rare, gold, mine, unique, potion, magic, chest, plain];
    const gathered = gatherFloor(floor);
    expect(gathered.gold).toBe(500);
    expect(gathered.chests).toEqual([true]);
    expect(gathered.gone).toEqual([gold, chest]);
    expect(gathered).not.toHaveProperty('taken');
    expect(gathered).not.toHaveProperty('stashed');
    // Nothing of the gear was touched: it lies there as it did.
    for (const p of [unique, rare, magic, plain, mine]) expect(p.dead).toBe(false);
  });

  test('Game takes nothing from the floor into the inventory or the stash as the run moves on past Baal', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const from = game.indexOf('private collectFloorLoot()');
    const collect = game.slice(from, game.indexOf('\n  }\n', from));
    expect(collect).toMatch(/const gathered = gatherFloor\(world\.pickups\);/);
    expect(collect).not.toMatch(/putInto|stashTab|inventoryOf/);
  });

  test('his screen names nothing taken: only what the chests gave', () => {
    expect(gatheredParts({ opened: [] })).toBeNull();
    const opened = [{ text: 'Blaze level 4', rarity: 'magic' as const }];
    expect(gatheredParts({ opened })?.map((p) => p.text).join('')).toBe('From the chests: Blaze level 4.');
  });
});

describe('the chests still on the floor as Baal falls open into his haul (HOR-886)', () => {
  test("gathered off the floor, wherever they lie, an act boss's told apart", () => {
    const boss = pickup(null, { kind: 'chest', value: 1 });
    const field = pickup(null, { kind: 'chest', value: 0 });
    const gathered = gatherFloor([boss, field]);
    expect(gathered.chests).toEqual([true, false]);
    expect(gathered.gone).toEqual([boss, field]);
  });

  test('his screen names what they gave, their gold left to the run', () => {
    const opened = [
      { text: 'Blaze level 4', rarity: 'magic' as const },
      { text: '42 gold', rarity: 'normal' as const },
    ];
    expect(chestParts(opened)?.map((p) => p.text).join('')).toBe('From the chests: Blaze level 4.');
    expect(chestParts([{ text: '42 gold', rarity: 'normal' }])).toBeNull();
  });

  test('an evolution in the list loses its "!" so the list reads cleanly (HOR-8682)', () => {
    const opened = [
      { text: 'Fire Bolt evolved into Hydra!', rarity: 'rare' as const },
      { text: 'Blaze level 4', rarity: 'magic' as const },
      { text: 'Frost Nova evolved into Blizzard!', rarity: 'rare' as const },
    ];
    expect(chestParts(opened)?.map((p) => p.text).join('')).toBe('From the chests: Fire Bolt evolved into Hydra, Blaze level 4, Frost Nova evolved into Blizzard.');
  });

  test('long names fold into "and N more" sooner, so the end screen menu stays clear of the belt (HOR-8682)', () => {
    const evolved = ['Frozen Armor evolved into Shiver Armor!', 'Shiver Armor evolved into Chilling Armor!', 'Ice Blast evolved into Glacial Spike!', 'Glacial Spike evolved into Blizzard!', 'Fire Bolt evolved into Fire Ball!', 'Fire Ball evolved into Meteor!'];
    const text = chestParts(evolved.map((t) => ({ text: t, rarity: 'rare' as const })))?.map((p) => p.text).join('') ?? '';
    expect(text).toBe('From the chests: Frozen Armor evolved into Shiver Armor, Shiver Armor evolved into Chilling Armor, Ice Blast evolved into Glacial Spike, and 3 more.');
    // One is always named, however long.
    expect(chestParts([{ text: 'x'.repeat(200), rarity: 'rare' }])?.length).toBe(2);
  });

  test('Game opens them, and the ones she picked up that had yet to open, before the hero is kept', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    // Their items aren't rolled (HOR-1352): the floor's gear stays as she leaves it (HOR-1238).
    expect(game).toMatch(/this\.pendingChests\.push\(\.\.\.gathered\.chests\);\n.*\n\s*while \(this\.pendingChests\.length > 0\) opened\.push\(\.\.\.this\.openNextChest\(false\)\);/);
  });
});

test('once the act boss has fallen, the hero keeps her last point of life (HOR-857)', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  expect(game).toMatch(/if \(player\.life <= 0 && this\.clearing\) player\.life = Math\.max\(1, player\.life\);\n\s*if \(player\.life <= 0\) this\.onLifeGone\(\);/);
});
