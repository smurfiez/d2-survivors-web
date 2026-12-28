// HOR-6256: the bases Charsi's Upgrade climbs (leaderboard/baseChains.ts), which the leaderboard service reads with no
// game code, held to the game's own base table: the gamble's chains (items.ts GAMBLE_CHAINS) and the classes' bases,
// each at its weapons.txt or armor.txt tier, normal, exceptional and elite.
import { describe, expect, test } from 'vitest';
import { BASE_CHAINS, baseTier, baseUp } from '../src/leaderboard/baseChains.ts';
import { baseList, gambleChains } from '../src/game/items.ts';

describe("Upgrade's base chains (HOR-6256)", () => {
  const bases = new Map(baseList().map((b) => [b.name, b]));

  test("are the gamble's chains and the classes' own, every one a base of the game's at its tier", () => {
    // The gamble's, in its order, then the classes' own. HOR-8935's Barbarian helms and Druid pelts are the gamble's
    // too, kept in their place among the classes' (the order the Forge's craft deals its bases from a seed by).
    const gambled = gambleChains();
    const before = gambled.filter(([normal]) => !['barbarian', 'druid'].includes(bases.get(normal)!.cls as string));
    expect(BASE_CHAINS.slice(0, before.length)).toEqual(before);
    for (const chain of gambled) expect(BASE_CHAINS, chain.join(' > ')).toContainEqual(chain);
    for (const chain of BASE_CHAINS) chain.forEach((name, tier) => expect(bases.get(name)?.tier, name).toBe(tier));
    // The class bases: each chain one class's and one item type's.
    for (const chain of BASE_CHAINS.slice(before.length)) {
      const [normal, ...up] = chain.map((name) => bases.get(name)!);
      for (const base of up) expect([base.cls, base.itype], base.name).toEqual([normal.cls, normal.itype]);
    }
  });

  test('every weapon and armour of the game is on one, never a ring, an amulet, a charm or a jewel', () => {
    const on = new Set(BASE_CHAINS.flat());
    for (const base of baseList()) {
      const gear = base.type === 'weapon' || ['head', 'body', 'shield', 'gloves', 'boots', 'belt'].includes(base.type);
      if (!gear) expect(on.has(base.name), base.name).toBe(false);
    }
    const missing = baseList().filter((b) => (b.type === 'weapon' || ['head', 'body', 'shield', 'gloves', 'boots', 'belt'].includes(b.type)) && !on.has(b.name));
    expect(missing.map((b) => b.name)).toEqual([]);
  });

  test('steps up from a base, never past its elite', () => {
    expect([baseTier('Cap'), baseTier('War Hat'), baseTier('Shako'), baseTier('Ring')]).toEqual([0, 1, 2, null]);
    expect([baseUp('Cap', 1), baseUp('Cap', 2), baseUp('Cap', 3), baseUp('War Hat', 1), baseUp('Shako', 1)]).toEqual(['War Hat', 'Shako', null, 'Shako', null]);
    // A Tiara's chains both end in the Diadem.
    expect([baseUp('Circlet', 1), baseUp('Coronet', 1), baseUp('Tiara', 1)]).toEqual(['Tiara', 'Tiara', 'Diadem']);
  });
});
