// HOR-8023: selling an item taken off a paper doll asks first; one from the inventory or the stash sells at once.
import { describe, expect, it } from 'vitest';
import { sellAsks, type Held } from '../src/game/meta.ts';
import type { Item } from '../src/game/items.ts';

const item = { id: 'i1', name: 'Shako', rarity: 'unique' } as unknown as Item;
const held = (from: Held['from']): Held => ({ item, cls: 'sorceress', from });

describe('selling the item in hand asks first only where it was worn (HOR-8023)', () => {
  it('asks for one taken off the paper doll', () => {
    expect(sellAsks(held({ slot: 'head' } as Held['from']), false)).toBe(true);
  });
  it("asks for one taken off the mercenary's doll", () => {
    expect(sellAsks(held({ slot: 'body', merc: 'rogue' } as unknown as Held['from']), false)).toBe(true);
  });
  it('sells at once from the inventory or a stash tab', () => {
    expect(sellAsks(held({ grid: 'inventory', x: 0, y: 0 } as Held['from']), false)).toBe(false);
    expect(sellAsks(held({ grid: 'stash', x: 0, y: 0 } as unknown as Held['from']), false)).toBe(false);
  });
  it('never asks at the Forge, where nothing is sold, or with nothing in hand', () => {
    expect(sellAsks(held({ slot: 'head' } as Held['from']), true)).toBe(false);
    expect(sellAsks(undefined, false)).toBe(false);
  });
});
