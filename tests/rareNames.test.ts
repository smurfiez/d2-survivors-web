// HOR-2827: a rare's name is one of D2 1.14's rareprefix.txt words and one of raresuffix.txt's, each from the rows whose
// item types (itype1-7, through itemtypes.txt's Equiv) the base is. The first gear commit's own lists had words D2
// never uses (Dragon, Vengeance, Orb, Road) and D2's on types it keeps them off (Coil on belts, Mallet on sceptres).
import { describe, expect, test } from 'vitest';
import { baseList, rareWords } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';

describe("rare names from D2's own word lists (HOR-2827)", () => {
  test("rareprefix.txt's 44 rows with a type (Storm twice), no invented first word, each on its types", () => {
    const any = new Set([...rareWords('prefix', 'tors'), ...rareWords('prefix', 'swor'), ...rareWords('prefix', 'ring'), ...rareWords('prefix', 'staf')]);
    expect(any.size).toBe(43);
    for (const word of ['Dragon', 'Vengeance', 'Warp', 'Rift']) expect(any.has(word), word).toBe(false);
    // Holocaust's string is "Armageddon", on body armor, helms, shields, swords and axes alone.
    expect(rareWords('prefix', 'tors')).toContain('Armageddon');
    expect(rareWords('prefix', 'ring')).not.toContain('Armageddon');
    expect(rareWords('prefix', 'ring')).toContain('Entropy');
    expect(rareWords('prefix', 'tors')).not.toContain('Entropy');
    expect(rareWords('prefix', 'wand')).toContain('Empyrian');
    expect(rareWords('prefix', 'swor').filter((w) => w === 'Storm')).toHaveLength(2);
  });

  test("each second word on D2's types alone", () => {
    expect(rareWords('suffix', 'belt')).not.toContain('Coil');
    expect(rareWords('suffix', 'ring')).toContain('Coil');
    expect(rareWords('suffix', 'scep')).not.toContain('Mallet');
    expect(rareWords('suffix', 'hamm')).toContain('Mallet');
    // An orb is a weapon (Song) and an orb (Gyre, Heart, Whorl): no Orb, Sphere, Shard, Glare, Star or Eye.
    expect(rareWords('suffix', 'orb').sort()).toEqual(['Gyre', 'Heart', 'Song', 'Whorl']);
    expect(rareWords('suffix', 'boot')).not.toContain('Road');
    expect(rareWords('suffix', 'amul')).toContain('Eye');
  });

  test('every base has words of both, and every name it can get reads in Korean', () => {
    const translator = new Translator([ko as Record<string, string>]);
    const missing: string[] = [];
    for (const base of baseList()) {
      const first = rareWords('prefix', base.itype);
      const second = rareWords('suffix', base.itype);
      expect(first.length, base.name).toBeGreaterThan(0);
      expect(second.length, base.name).toBeGreaterThan(0);
      for (const a of first) for (const b of second) if (!(`${a} ${b}` in ko)) missing.push(`${a} ${b}`);
    }
    expect([...new Set(missing)]).toEqual([]);
    expect(translator.translate('Loath Visor')).toBe('지긋지긋한 모자챙');
  });
});
