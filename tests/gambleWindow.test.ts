// HOR-5561's follow-up (the owner, 1 Nov): a gamble's upgrade is decided as its window fills, as D2 1.14 decides it
// (SUNITNPC.cpp: the item's exceptional or elite version at its own item level, before the item is made), not when
// it's bought. What the window shows is what's bought, priced as that base, the same on every look and load: each
// place keeps the base it was filled with and its item level (Item.gambleRoll). A saved offer without them (one
// from before HOR-5561, with an elite base or a scepter, or from before the decisions were kept) is rolled again as
// it's next shown (meta.ts gambleFor), and nothing else in the save changes.
import { describe, expect, test } from 'vitest';
import { useItemStats } from '../src/game/itemStats.ts';
import { baseList, gambleChains, gambleOffer, isGambleSlot, priceLevel, type Item } from '../src/game/items.ts';
import { gambleFor, gambleLevel, gambleOn, gamblePrice, loadSave, writeSave, type Save } from '../src/game/meta.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const ROWS = new Map(baseList().map((row) => [row.name, row]));
const CHAIN_OF = new Map(gambleChains().flatMap((chain) => chain.map((name) => [name, chain] as const)));

/** A plain normal item on `base`, as an offer's place or an older save's held it (no Item.gambleRoll). */
const plain = (base: string, id: string): Item => ({ id, base, type: ROWS.get(base)!.type, rarity: 'normal', name: base, level: 60, mods: [] }) as Item;

/** A save whose barbarian has fought Hell to 25 minutes (gamble level 80 or so), with gold and a stashed item. */
function hellSave(): Save {
  const save = loadSave('barbarian');
  save.unlocked.barbarian = 'hell';
  save.bestTimes.hell = 25 * 60;
  save.gold = 12345;
  save.stashTabs = { barbarian: [plain('Ring', 'kept-ring')] };
  return save;
}

/** The save as stored, but for `cls`'s gamble offer. */
const restOf = (save: Save, cls: 'barbarian' | 'sorceress') => JSON.stringify({ ...save, gambleByClass: { ...save.gambleByClass, [cls]: undefined } });

describe("a gamble's upgrade is decided as its window fills (HOR-5561)", () => {
  test('each place keeps its gamble.txt base and item level, and shows the base it became there', () => {
    seedRandom(5561);
    let upgraded = 0;
    for (let i = 0; i < 300; i++)
      for (const place of gambleOffer(60, 99, 'barbarian', 12)) {
        expect(isGambleSlot(place), place.base).toBe(true);
        const roll = place.gambleRoll!;
        expect(ROWS.get(roll.from)!.tier, roll.from).toBe(0);
        expect(roll.ilvl).toBeGreaterThanOrEqual(94);
        expect(roll.ilvl).toBeLessThanOrEqual(99);
        if (place.type !== 'ring' && place.type !== 'amulet') expect(CHAIN_OF.get(roll.from), roll.from).toContain(place.base);
        expect(place.name).toBe(place.base);
        if (place.base !== roll.from) upgraded++;
      }
    // At level 99 most bases that can go exceptional do.
    expect(upgraded).toBeGreaterThan(1000);
  });

  test('the price is the base shown: an upgraded place costs what its own base costs', () => {
    seedRandom(7);
    const place = gambleOffer(60, 99, 'barbarian', 12).find((item) => item.base !== item.gambleRoll!.from)!;
    expect(place).toBeDefined();
    expect(gamblePrice(place, 90)).toBe(gamblePrice(plain(place.base, 'x'), 90));
    expect(gamblePrice(place, 90)).toBeGreaterThan(gamblePrice(plain(place.gambleRoll!.from, 'x'), 90));
  });

  test("what's bought is on the base the window shows, at the place's item level", () => {
    useItemStats(ITEM_STATS);
    seedRandom(11);
    const save = hellSave();
    const { difficulty, tier } = gambleLevel(save, 'barbarian');
    for (let i = 0; i < 40; i++) {
      for (const place of gambleFor(save, 'barbarian')) {
        const item = gambleOn(save, 'barbarian', place, 100);
        expect(item.base, `${item.name} from ${place.base}`).toBe(place.base);
        expect(item.level).toBe(priceLevel(difficulty, place.gambleRoll!.ilvl, tier));
        expect(item.gambleRoll).toBeUndefined();
      }
      save.gambleByClass.barbarian = undefined;
    }
    useItemStats(null);
  });

  test('a bought place is filled again with its own gamble.txt base, the rest of the offer as it was', () => {
    seedRandom(13);
    const save = hellSave();
    const before = gambleFor(save, 'barbarian');
    const place = before.find((item) => item.type !== 'ring' && item.type !== 'amulet')!;
    gambleOn(save, 'barbarian', place, 100);
    const after = save.gambleByClass.barbarian!;
    expect(after).toHaveLength(before.length);
    const at = before.indexOf(place);
    expect(after[at].id).not.toBe(place.id);
    expect(after[at].gambleRoll!.from).toBe(place.gambleRoll!.from);
    expect(isGambleSlot(after[at])).toBe(true);
    expect(after.filter((_, i) => i !== at)).toEqual(before.filter((_, i) => i !== at));
  });

  test('the same offer on every look and every load, its decisions kept', () => {
    seedRandom(17);
    const save = hellSave();
    const offer = gambleFor(save, 'barbarian');
    expect(gambleFor(save, 'barbarian')).toBe(offer);
    writeSave(save);
    const shown = JSON.stringify(offer);
    for (let load = 0; load < 3; load++) {
      const loaded = loadSave('barbarian');
      expect(JSON.stringify(loaded.gambleByClass.barbarian)).toBe(shown);
      expect(JSON.stringify(gambleFor(loaded, 'barbarian'))).toBe(shown);
      writeSave(loaded);
    }
  });
});

describe('a saved offer from before the window kept its decisions is rolled again (meta.ts gambleFor)', () => {
  /** An older build's save: `offer` for the barbarian (no Item.gambleRoll), a current offer for the sorceress. */
  function olderSave(offer: Item[]) {
    seedRandom(19);
    const save = hellSave();
    save.unlocked.sorceress = 'nightmare';
    const sorceress = gambleFor(save, 'sorceress');
    save.gambleByClass.barbarian = offer;
    writeSave(save);
    return { sorceress: JSON.stringify(sorceress) };
  }

  const cases: [string, Item[]][] = [
    // Before HOR-5561: each kind's highest tier, all elite late, and a scepter.
    ['an elite base and a scepter', [plain('Ring', 'old-ring'), plain('Amulet', 'old-amulet'), plain('Demonhead', 'old-head'), plain('Caduceus', 'old-scepter')]],
    // HOR-5561 before this: gamble.txt's normal bases, their upgrade to come once bought.
    ['gamble.txt bases with no decision', [plain('Ring', 'old-ring'), plain('Amulet', 'old-amulet'), plain('Mask', 'old-mask'), plain('Plate Mail', 'old-plate')]],
  ];

  for (const [what, offer] of cases)
    test(`an older save's offer (${what}) loads, is replaced by a valid offer, and the rest of the save stays`, () => {
      const { sorceress } = olderSave(offer);
      const loaded = loadSave('barbarian');
      // It loads as it was stored.
      expect(loaded.gambleByClass.barbarian!.map((item) => item.id)).toEqual(offer.map((item) => item.id));
      expect(loaded.gold).toBe(12345);
      const rest = restOf(loaded, 'barbarian');
      // Shown, it's rolled again: every place one the window fills now, none of the old ones.
      const fresh = gambleFor(loaded, 'barbarian');
      expect(fresh.length).toBeGreaterThan(2);
      expect(fresh.every(isGambleSlot)).toBe(true);
      expect(fresh.some((item) => offer.some((old) => old.id === item.id))).toBe(false);
      for (const type of ['ring', 'amulet'] as const) expect(fresh.some((item) => item.type === type)).toBe(true);
      // Nothing else changed, in memory or as stored, the sorceress's current offer included.
      expect(restOf(loaded, 'barbarian')).toBe(rest);
      const stored = loadSave('barbarian');
      expect(restOf(stored, 'barbarian')).toBe(rest);
      expect(JSON.stringify(stored.gambleByClass.sorceress)).toBe(sorceress);
      expect(JSON.stringify(stored.gambleByClass.barbarian)).toBe(JSON.stringify(fresh));
    });

  test("an older save's offer round-trips as it was until it's shown", () => {
    const offer = cases[0][1];
    olderSave(offer);
    const first = loadSave('barbarian');
    writeSave(first);
    const again = loadSave('barbarian');
    expect(JSON.stringify(again)).toBe(JSON.stringify(first));
    expect(JSON.stringify(again.gambleByClass.barbarian)).toBe(JSON.stringify(offer));
  });

  test('a current offer is kept as it is', () => {
    const { sorceress } = olderSave(cases[0][1]);
    const loaded = loadSave('sorceress');
    const offer = gambleFor(loaded, 'sorceress');
    expect(JSON.stringify(offer)).toBe(sorceress);
    expect(offer.every(isGambleSlot)).toBe(true);
  });

  test("a decision that doesn't fit its item, or doesn't read, rolls the offer again; the item still loads", () => {
    seedRandom(23);
    const save = hellSave();
    const offer = gambleFor(save, 'barbarian');
    const ring = offer.find((item) => item.type === 'ring')!;
    const tampered: [string, Item][] = [
      // An elite base below its qlvl, a base its decision's isn't upgraded to, an item level past 99, garbage.
      ['elite under its level', { ...plain('Demonhead', 'bad-1'), gambleRoll: { from: 'Mask', ilvl: 60 } }],
      ['another chain', { ...plain('Demonhead', 'bad-2'), gambleRoll: { from: 'Cap', ilvl: 99 } }],
      ['past 99', { ...ring, id: 'bad-3', gambleRoll: { from: 'Ring', ilvl: 120 } }],
      ['garbage', { ...ring, id: 'bad-4', gambleRoll: 'Ring' as never }],
    ];
    for (const [why, item] of tampered) {
      save.gambleByClass.barbarian = [...offer.filter((place) => place !== ring), item];
      writeSave(save);
      const loaded = loadSave('barbarian');
      expect(loaded.gambleByClass.barbarian!.some((place) => place.id === item.id), why).toBe(true);
      const fresh = gambleFor(loaded, 'barbarian');
      expect(fresh.some((place) => place.id === item.id), why).toBe(false);
      expect(fresh.every(isGambleSlot), why).toBe(true);
    }
  });
});
