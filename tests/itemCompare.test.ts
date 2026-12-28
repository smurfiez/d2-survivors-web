import { describe, expect, test } from 'vitest';
import { layoutCompare, wornToCompare, type Area, type Size } from '../src/game/itemCompare.ts';
import type { EquipSlot, Item } from '../src/game/items.ts';

let ids = 0;
const item = (base: string, type: string, extra: Partial<Item> = {}) =>
  ({ id: `cmp${++ids}`, base, type, rarity: 'magic', name: `Fine ${base}`, level: 3, mods: [], ...extra }) as unknown as Item;

describe('wornToCompare (HOR-1605)', () => {
  const helm = item('Cap', 'head');
  const sword = item('Short Sword', 'weapon');
  const shield = item('Buckler', 'shield');
  const left = item('Claws', 'weapon');
  const [ring1, ring2] = [item('Ring', 'ring'), item('Ring', 'ring')];
  const worn: Partial<Record<EquipSlot, Item>> = { head: helm, weapon: sword, shield, ring1, ring2 };

  test('gear compares with what is worn in its own slot', () => {
    expect(wornToCompare(item('Skull Cap', 'head'), worn)).toEqual([helm]);
    expect(wornToCompare(item('Large Shield', 'shield'), worn)).toEqual([shield]);
    expect(wornToCompare(item('Boots', 'boots'), worn)).toEqual([]);
  });

  test('a ring shows both worn rings, or the one there is', () => {
    expect(wornToCompare(item('Ring', 'ring'), worn)).toEqual([ring1, ring2]);
    expect(wornToCompare(item('Ring', 'ring'), { ring2 })).toEqual([ring2]);
  });

  test('a weapon shows the one in hand: the right hand, else a dual wielder’s left alone', () => {
    expect(wornToCompare(item('Axe', 'weapon'), worn)).toEqual([sword]);
    expect(wornToCompare(item('Axe', 'weapon'), { shield: left })).toEqual([left]);
    expect(wornToCompare(item('Axe', 'weapon'), { shield })).toEqual([]);
  });

  test('Wirt’s Leg and quest items are worn by no one, and an item never compares with itself', () => {
    expect(wornToCompare(item("Wirt's Leg", 'weapon', { rarity: 'unique', name: "Wirt's Leg" }), worn)).toEqual([]);
    expect(wornToCompare(item('Book of Skill', 'quest', { quest: 'den' as never }), worn)).toEqual([]);
    expect(wornToCompare(helm, worn)).toEqual([]);
  });
});

describe('layoutCompare (HOR-1605)', () => {
  const GAP = 8;
  const desktop: Area = { left: 8, top: 8, right: 1912, bottom: 1072 };
  // A narrow window, taller than wide, and a small wide one, less the edge.
  const narrow: Area = { left: 8, top: 55, right: 382, bottom: 802 };
  const small: Area = { left: 55, top: 8, right: 789, bottom: 382 };
  const box = (width: number, height: number): Size => ({ width, height });
  const at = (left: number, top: number, width = 28, height = 28) => ({ left, top, right: left + width, bottom: top + height });

  /** Every box inside the room, and no two overlapping. */
  const sound = (room: Area, sizes: Size[], layout: ReturnType<typeof layoutCompare>) => {
    const rects = layout.at.map((p, i) => ({ ...p, right: p.left + sizes[i].width * layout.scale, bottom: p.top + sizes[i].height * layout.scale }));
    for (const r of rects) {
      expect(r.left).toBeGreaterThanOrEqual(room.left - 1e-6);
      expect(r.top).toBeGreaterThanOrEqual(room.top - 1e-6);
      expect(r.right).toBeLessThanOrEqual(room.right + 1e-6);
      expect(r.bottom).toBeLessThanOrEqual(room.bottom + 1e-6);
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]];
        expect(a.right <= b.left + 1e-6 || b.right <= a.left + 1e-6 || a.bottom <= b.top + 1e-6 || b.bottom <= a.top + 1e-6).toBe(true);
      }
    }
    return rects;
  };

  test('on a desktop the worn box goes left of the item’s, both above the item, its box centred on it', () => {
    const sizes = [box(300, 200), box(280, 240)];
    const anchor = at(1000, 600);
    const layout = layoutCompare(anchor, sizes, desktop, GAP);
    expect(layout).toMatchObject({ stacked: false, scale: 1 });
    const [mine, worn] = sound(desktop, sizes, layout);
    expect((mine.left + mine.right) / 2).toBeCloseTo(1014);
    expect(worn.right).toBeCloseTo(mine.left - GAP);
    // Their bottoms line up just above the item.
    expect(mine.bottom).toBeCloseTo(anchor.top - GAP);
    expect(worn.bottom).toBeCloseTo(anchor.top - GAP);
  });

  test('an item at the left edge puts the worn boxes on its right', () => {
    const sizes = [box(300, 200), box(280, 240), box(280, 220)];
    const layout = layoutCompare(at(20, 600), sizes, desktop, GAP);
    const [mine, ring1, ring2] = sound(desktop, sizes, layout);
    expect(ring1.left).toBeCloseTo(mine.right + GAP);
    expect(ring2.left).toBeCloseTo(ring1.right + GAP);
  });

  test('near the top of the screen the boxes go below the item, their tops lined up', () => {
    const sizes = [box(300, 200), box(280, 240)];
    const anchor = at(1000, 100);
    const [mine, worn] = sound(desktop, sizes, layoutCompare(anchor, sizes, desktop, GAP));
    expect(mine.top).toBeCloseTo(anchor.bottom + GAP);
    expect(worn.top).toBeCloseTo(anchor.bottom + GAP);
  });

  test('a narrow window stacks them, the item’s box nearest the item', () => {
    const sizes = [box(230, 220), box(240, 260)];
    const anchor = at(180, 700);
    const layout = layoutCompare(anchor, sizes, narrow, GAP);
    expect(layout).toMatchObject({ stacked: true, scale: 1 });
    const [mine, worn] = sound(narrow, sizes, layout);
    expect(worn.bottom).toBeCloseTo(mine.top - GAP);
    expect(mine.bottom).toBeCloseTo(anchor.top - GAP);
  });

  test('narrow, with an item high on the screen, the item’s box comes first under it', () => {
    const sizes = [box(230, 220), box(240, 260)];
    const anchor = at(180, 120);
    const [mine, worn] = sound(narrow, sizes, layoutCompare(anchor, sizes, narrow, GAP));
    expect(mine.top).toBeCloseTo(anchor.bottom + GAP);
    expect(worn.top).toBeCloseTo(mine.bottom + GAP);
  });

  test('a small wide window keeps them side by side', () => {
    const sizes = [box(230, 220), box(240, 260)];
    const layout = layoutCompare(at(600, 300), sizes, small, GAP);
    expect(layout).toMatchObject({ stacked: false, scale: 1 });
    sound(small, sizes, layout);
  });

  test('three long boxes too tall for a narrow window shrink alike to fit inside it', () => {
    const sizes = [box(260, 380), box(250, 300), box(250, 320)];
    const layout = layoutCompare(at(180, 600), sizes, narrow, GAP);
    expect(layout.scale).toBeLessThan(1);
    expect(layout.scale).toBeGreaterThan(0.5);
    sound(narrow, sizes, layout);
  });
});
