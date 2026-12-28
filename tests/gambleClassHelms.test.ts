// HOR-8935: the owner's call, 1 Dec ("add them to gamble", on a player's report that no reroll ever showed one). Gheed's gamble offers the Barbarian's helms and the Druid's pelts, which D2's gamble.txt
// lacks, so the two classes whose head slot is their own can gamble it. Each is offered to its own class alone and
// upgrades to exceptional or elite at D2's chances as any of the list's bases; nothing else in the gamble changes (no
// ethereal gambles).
import { describe, expect, test } from 'vitest';
import { seedRandom } from './random.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { baseList, gamble, gambleChains, gambleOffer, gambleRefill, isGambleBase, isGambleSlot, type Item } from '../src/game/items.ts';

const ROWS = new Map(baseList().map((row) => [row.name, row]));
/** Each class helm's normal, exceptional and elite versions, as armor.txt's UberCode and UltraCode chain them. */
const BARBARIAN = [
  ['Jawbone Cap', 'Jawbone Visor', 'Carnage Helm'],
  ['Fanged Helm', 'Lion Helm', 'Fury Visor'],
  ['Horned Helm', 'Rage Mask', 'Destroyer Helm'],
  ['Assault Helmet', 'Savage Helmet', 'Conqueror Crown'],
  ['Avenger Guard', 'Slayer Guard', 'Guardian Crown'],
];
const DRUID = [
  ['Wolf Head', 'Alpha Helm', 'Blood Spirit'],
  ['Hawk Helm', 'Griffon Headdress', 'Sun Spirit'],
  ['Antlers', "Hunter's Guise", 'Earth Spirit'],
  ['Falcon Mask', 'Sacred Feathers', 'Sky Spirit'],
  ['Spirit Mask', 'Totemic Mask', 'Dream Spirit'],
];
const OWN = { barbarian: BARBARIAN, druid: DRUID } as const;

/** The normal class helms offered to `cls` at character level `clvl`, over `tries` offers. */
function offeredHelms(cls: string, clvl: number, tries = 400): Set<string> {
  const found = new Set<string>();
  for (let i = 0; i < tries; i++)
    for (const item of gambleOffer(60, clvl, cls as never, 12)) {
      const from = item.gambleRoll!.from;
      if (ROWS.get(from)?.cls === 'barbarian' || ROWS.get(from)?.cls === 'druid') found.add(from);
    }
  return found;
}

describe("the gamble's Barbarian helms and Druid pelts (HOR-8935)", () => {
  test("they're on the gamble's list, each chained to its exceptional and elite version", () => {
    const chains = gambleChains();
    for (const chain of [...BARBARIAN, ...DRUID]) {
      expect(chains, chain.join(' > ')).toContainEqual(chain);
      expect(chain.map((name) => ROWS.get(name)?.tier), chain.join(' > ')).toEqual([0, 1, 2]);
      expect(isGambleBase(chain[0]), chain[0]).toBe(true);
    }
  });

  test('a Barbarian is offered every Barbarian helm and a Druid every pelt, and no other class either', () => {
    seedRandom(1);
    for (const [cls, chains] of Object.entries(OWN)) expect([...offeredHelms(cls, 99)].sort(), cls).toEqual(chains.map(([normal]) => normal).sort());
    for (const { id: cls } of ROSTER) if (!(cls in OWN)) expect([...offeredHelms(cls, 99, 200)], cls).toEqual([]);
  });

  test('early on only the low ones: at level 1 a Jawbone Cap or a Wolf Head at most', () => {
    seedRandom(2);
    for (const found of [offeredHelms('barbarian', 1), offeredHelms('druid', 1)]) for (const name of found) expect(ROWS.get(name)!.qlvl, name).toBeLessThanOrEqual(5);
  });

  test("a place upgrades at D2's chances and stays an offer the window keeps; a gamble on it is the class's helm", () => {
    seedRandom(3);
    for (const [cls, chains] of Object.entries(OWN))
      for (const chain of chains) {
        const place = { id: 'x', base: chain[0], type: 'head', rarity: 'normal', name: chain[0], level: 60, mods: [], gambleRoll: { from: chain[0], ilvl: 99 } } as Item;
        const seen = new Set<string>();
        for (let i = 0; i < 400; i++) {
          const slot = gambleRefill(place, 99)!;
          expect(chain, slot.base).toContain(slot.base);
          expect(isGambleSlot(slot), slot.base).toBe(true);
          seen.add(slot.base);
          const item = gamble(slot, slot.gambleRoll!.ilvl, 60, cls as never);
          expect(item.base).toBe(slot.base);
          expect(item.type).toBe('head');
          expect(item.ethereal ?? false).toBe(false);
        }
        expect([...seen].sort(), chain.join(' > ')).toEqual([...chain].sort());
      }
  });
});
