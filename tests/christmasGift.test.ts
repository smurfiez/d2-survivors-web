// A present a day at the camp's Christmas tree (HOR-9090, christmasGift.ts): its day, the save's record of it, and what
// a present can be (the owner's, 4 Dec): Burning Essences, a rare jewel, a skiller of the class, unique jewellery, a SoJ.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { GIFT_ESSENCES, GIFT_LEVEL, GIFT_ROOM, giftDay, giftDue, isSkillerOf, readGiftDay, rollGift } from '../src/game/christmasGift.ts';
import { itemSize, JEWEL, makeEssence, rollMatches, STACK_MOST, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { INVENTORY, put } from '../src/game/itemGrid.ts';
import { essenceCount } from '../src/game/essences.ts';
import { loadSave } from '../src/game/meta.ts';
import { apply } from '../src/game/saveActions.ts';
import { itemProblem } from '../src/game/saveCheck.ts';
import { seedRandom } from './random.ts';

describe('its day', () => {
  test('the UTC day of the stamp, so a day turns at midnight UTC', () => {
    expect(giftDay(Date.UTC(2026, 11, 24, 0, 0))).toBe(giftDay(Date.UTC(2026, 11, 24, 23, 59)));
    expect(giftDay(Date.UTC(2026, 11, 25))).toBe(giftDay(Date.UTC(2026, 11, 24)) + 1);
  });

  test('due once a day: none taken, or one taken another day', () => {
    const at = Date.UTC(2026, 11, 24, 12);
    expect(giftDue(undefined, at)).toBe(true);
    expect(giftDue(giftDay(at), at)).toBe(false);
    expect(giftDue(giftDay(at) - 1, at)).toBe(true);
  });

  test("the save's record read strictly: a whole day number", () => {
    expect(readGiftDay(20811)).toBe(20811);
    for (const bad of [-1, 2.5, '20811', null, 1e7]) expect(readGiftDay(bad)).toBeUndefined();
  });
});

describe('a present', () => {
  test('Burning Essences, a rare jewel, a skiller of the hero’s class, a unique ring or amulet or a SoJ, each about as often as its weight', () => {
    seedRandom(9090);
    const seeds = globalThis as { d2sItemSeeds?: boolean };
    seeds.d2sItemSeeds = true;
    const kinds = new Map<string, number>();
    const N = 600;
    for (let i = 0; i < N; i++) {
      const item = rollGift('sorceress');
      const kind =
        item.base === TERROR_ESSENCE
          ? 'essences'
          : item.base === JEWEL
            ? 'jewel'
            : item.type === 'charm'
              ? 'skiller'
              : item.name === 'The Stone of Jordan'
                ? 'soj'
                : item.rarity === 'unique' && (item.base === 'Ring' || item.base === 'Amulet')
                  ? 'jewellery'
                  : 'other';
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      if (kind === 'essences') {
        expect(item.count).toBeGreaterThanOrEqual(GIFT_ESSENCES[0]);
        expect(item.count).toBeLessThanOrEqual(Math.min(GIFT_ESSENCES[1], STACK_MOST));
      }
      if (kind === 'jewel') expect(item.rarity).toBe('rare');
      if (kind === 'skiller') {
        expect(item.base).toBe('Grand Charm');
        expect(isSkillerOf(item, 'sorceress')).toBe(true);
      }
      // A real roll, which its seed rolls again (the leaderboard's check), at item level 85; a unique's only with the
      // tables' stats (makeUnique).
      if (kind === 'jewel' || kind === 'skiller' || item.stats) {
        expect(item.roll?.[2]).toBe(GIFT_LEVEL);
        expect(rollMatches(item)).toBe(true);
      }
      expect(itemProblem(item)).toBeNull();
    }
    expect(kinds.get('other')).toBeUndefined();
    expect(kinds.get('essences')! / N).toBeCloseTo(0.35, 1);
    expect(kinds.get('jewel')! / N).toBeCloseTo(0.25, 1);
    expect(kinds.get('skiller')! / N).toBeCloseTo(0.2, 1);
    expect(kinds.get('jewellery')! / N).toBeCloseTo(0.15, 1);
    expect(kinds.get('soj')! / N).toBeCloseTo(0.05, 1);
  });

  test("given: Burning Essences into the count off the grid (HOR-8315), anything else into the hero's inventory", () => {
    const given = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      // Holding some already: the present fills that stack, and still says how many it gave (its banner's count).
      const save = loadSave('sorceress');
      save.essences = [makeEssence(1, 20, TERROR_ESSENCE)];
      const r = apply(save, { kind: 'christmasGift', cls: 'sorceress', seed });
      if (!r.ok) throw new Error(r.error);
      const item = r.done.item!;
      const bag = r.save.inventoryByClass.sorceress ?? [];
      if (item.base === TERROR_ESSENCE) {
        given.add('count');
        expect(item.count).toBeGreaterThanOrEqual(GIFT_ESSENCES[0]);
        expect(essenceCount(r.save, TERROR_ESSENCE)).toBe(20 + item.count!);
        expect(bag).toHaveLength(0);
      } else {
        given.add('inventory');
        expect(bag.map((it) => it.id)).toEqual([item.id]);
      }
      expect(r.save.christmasGift).toBeDefined();
    }
    expect([...given].sort()).toEqual(['count', 'inventory']);
  });

  test('no room for the largest present: refused before the roll, so a bag kept nearly full never turns one down for another', () => {
    for (let seed = 1; seed <= 40; seed++) {
      seedRandom(seed);
      const [w, h] = itemSize(rollGift('sorceress'));
      expect(w * h).toBeLessThanOrEqual(itemSize(GIFT_ROOM)[0] * itemSize(GIFT_ROOM)[1]);
    }
    // Every cell full but one: a ring, a jewel or essences would fit, a Grand Charm wouldn't. Every seed is refused alike.
    const save = loadSave('sorceress');
    const bag: Item[] = (save.inventoryByClass.sorceress = []);
    for (let x = 0; x < INVENTORY.columns; x++) {
      for (let y = 0; y < INVENTORY.rows; y++) if (x + y > 0) put(bag, { id: `j${x}-${y}`, base: JEWEL, type: 'jewel', rarity: 'normal', name: JEWEL, level: 1, mods: [] }, { x, y });
    }
    for (let seed = 1; seed <= 20; seed++) {
      const r = apply(save, { kind: 'christmasGift', cls: 'sorceress', seed });
      expect(r.ok ? 'given' : r.error).toBe('room');
    }
    expect(save.christmasGift).toBeUndefined();
  });
});
