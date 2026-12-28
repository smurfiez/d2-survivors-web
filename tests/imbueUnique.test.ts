// HOR-5887: the owner's call, 8 Nov ("yes, ok" to Discord's report that an imbue made a unique, not a rare):
// Charsi's Imbue makes the white base she shows one of that base's uniques at the class's gamble level, where D2's
// makes a rare. She shows a base with a unique in reach; a base with none still makes a rare.
import { describe, expect, test } from 'vitest';
import { seedRandom } from './random.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { imbue, imbueBase, uniqueList } from '../src/game/items.ts';

const UNIQUES = uniqueList();

const uniquesOf = (base: string, ilvl: number) => UNIQUES.filter((def) => def.base === base && def.lvl <= ilvl);

describe("Charsi's Imbue makes a unique (HOR-5887)", () => {
  test('every class, at every gamble level, is shown a base with a unique in reach, and the Imbue makes one of them', () => {
    seedRandom(5887);
    for (const { id: cls } of ROSTER)
      for (const ilvl of [12, 30, 55, 75, 99]) {
        for (let i = 0; i < 25; i++) {
          const base = imbueBase(60, ilvl, cls);
          const eligible = uniquesOf(base.base, ilvl);
          expect(eligible.length, `${cls} ${ilvl} ${base.base}`).toBeGreaterThan(0);
          const item = imbue(base, ilvl, 60, cls);
          expect(item.rarity, `${cls} ${ilvl} ${base.base}`).toBe('unique');
          expect(item.base).toBe(base.base);
          expect(eligible.map((def) => def.name)).toContain(item.name);
        }
      }
  });

  test('a base with no unique at its item level still makes a rare, as D2 does', () => {
    seedRandom(1);
    const base = UNIQUES.map((def) => def.base).find((name) => uniquesOf(name, 99).length > 0 && uniquesOf(name, 1).length === 0)!;
    const offered = { ...imbueBase(60, 99, 'barbarian'), base, name: base };
    const item = imbue(offered, 1, 1, 'barbarian');
    expect(item.rarity).toBe('rare');
    expect(item.base).toBe(base);
  });
});
