// HOR-4663: kits with sockets and jewels in them, for the tests that hold the leaderboard's rules to the game's own
// numbers (tests/leaderboardAttack.test.ts, tests/leaderboardFind.test.ts, tests/legitFuzz.test.ts): every worn item
// that can hold one gets its sockets as the game gives them, filled with jewels.
import { JEWEL, larzukSockets, mostSockets, ownSockets, rollBase, socketJewel, type Item, type Mod } from '../src/game/items.ts';

/** A magic jewel of `name` with `mods`, its prefix's and suffix's top rolls, as a drop makes one. */
export const jewelOf = (name: string, mods: Mod[]): Item => ({ id: `j${Math.random().toString(36).slice(2, 9)}`, base: JEWEL, type: 'jewel', rarity: 'magic', name, level: 90, mods });

/** D2's strongest jewels for a blow, for Magic Find and for Gold Find, each at its best. */
export const TOP_JEWELS = {
  attack: () =>
    jewelOf('Ruby Jewel of Carnage', [
      { stat: 'enhancedDamage', value: 40 },
      { stat: 'maxDamage', value: 15 },
    ]),
  magicFind: () =>
    jewelOf('Emerald Jewel of Prosperity', [
      { stat: 'magicFind', value: 7 },
      { stat: 'magicFind', value: 10 },
    ]),
  goldFind: () => jewelOf('Jewel of Avarice', [{ stat: 'goldFind', value: 30 }]),
};

/** A jewel as a drop rolls one at item level `ilvl`: magic or rare in turn. */
export const rolledJewel = (i: number, ilvl = 85) => rollBase(JEWEL, i % 3 ? 'magic' : 'rare', 60, ilvl, 'sorceress');

/**
 * `items` with sockets, each filled by `jewel(n)`: a unique's or set item's own, else Larzuk's (a magic item's 2), as
 * the game gives them. Copies: the items themselves are left as they were.
 */
export function socketKit(items: Item[], jewel: (n: number) => Item): Item[] {
  let n = 0;
  return items.map((item) => {
    const copy: Item = JSON.parse(JSON.stringify(item));
    if (copy.rarity === 'runeword' || mostSockets(copy) === 0) return copy;
    copy.sockets = ownSockets(copy) || larzukSockets(copy, () => 0.9);
    for (let i = 0; i < copy.sockets; i++) socketJewel(copy, jewel(n++));
    return copy;
  });
}
