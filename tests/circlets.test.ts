// HOR-311: circlets are a kind of their own at D2's armor.txt rarity (items.ts pickBase), so they drop wherever their
// bases are in reach, Nightmare's and Hell's first acts too, at about D2's share of heads.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { baseCap, baseList, dropItemLevel, gambleOffer, rollItem, type Difficulty } from '../src/game/items.ts';
import { seedRandom } from './random.ts';

const BASES = new Map(baseList().map((b) => [b.name, b]));
const isCirclet = (name: string) => BASES.get(name)!.itype === 'circ';

/** `count` drops of the act's first area on `difficulty` for `cls`: the heads among them and which were circlets. */
function heads(difficulty: Difficulty, act: number, cls: ClassName, count = 30000) {
  seedRandom(311 + act);
  const itemLevel = dropItemLevel(act, 0, difficulty);
  const found: string[] = [];
  for (let i = 0; i < count; i++) {
    const item = rollItem(0, 0, { minRarity: 'magic', difficulty, itemLevel, cls });
    if (item.type === 'head' && item.rarity !== 'unique') found.push(item.base);
  }
  return { all: found.length, circlets: found.filter(isCirclet), cap: baseCap(itemLevel) };
}

describe('HOR-311: circlets drop as D2 drops them', () => {
  test("in Nightmare's and Hell's first acts too, where the head kind's two highest bases were helms", () => {
    const nightmare = heads('nightmare', 0, 'sorceress');
    expect(new Set(nightmare.circlets)).toEqual(new Set(['Circlet']));
    // Hell's Act I reaches the Coronet (qlvl 52) beside the Circlet: a kind's two highest bases in reach, as any kind's.
    const hell = heads('hell', 0, 'sorceress');
    expect(new Set(hell.circlets)).toEqual(new Set(['Circlet', 'Coronet']));
    for (const { circlets, cap } of [nightmare, hell]) for (const name of circlets) expect(BASES.get(name)!.qlvl).toBeLessThanOrEqual(cap);
  }, 60_000);

  test("at about D2's share: a circlet's rarity 1 against most helms' 4, some 2 heads in a hundred", () => {
    for (const [difficulty, act] of [['normal', 4], ['nightmare', 0], ['nightmare', 4], ['hell', 0]] as const) {
      for (const cls of ['sorceress', 'barbarian'] as const) {
        const { all, circlets } = heads(difficulty, act, cls);
        const share = circlets.length / all;
        expect(share, `${difficulty} ${act + 1}, ${cls}`).toBeGreaterThan(0.01);
        expect(share, `${difficulty} ${act + 1}, ${cls}`).toBeLessThan(0.035);
      }
    }
  }, 60_000);

  test("a gamble's offer can hold one, as any other head", () => {
    let offered = 0;
    for (let seed = 1; seed <= 400; seed++) {
      seedRandom(seed);
      offered += gambleOffer(0, 85, 'sorceress', 12).filter((item) => isCirclet(item.base)).length;
    }
    expect(offered).toBeGreaterThan(0);
  });
});
