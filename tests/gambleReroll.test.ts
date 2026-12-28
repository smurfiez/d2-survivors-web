// HOR-2351: a Reroll for the gamble's offer. D2 lays out another offer, free, each time a vendor's window opens again;
// here the offer is kept in the save, so the Reroll is that reopening, free. It changes only which bases lie there,
// never what a gamble on one costs or rolls.
import { describe, expect, test } from 'vitest';
import { useItemStats } from '../src/game/itemStats.ts';
import { gambleFor, gambleLevel, gamblePrice, loadSave, rerollGamble } from '../src/game/meta.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

describe("the gamble's Reroll (meta.ts rerollGamble)", () => {
  test('another offer for the class, kept in the save, its ring and amulet still there, free', () => {
    useItemStats(ITEM_STATS);
    seedRandom(2351);
    const save = loadSave('barbarian');
    save.unlocked.barbarian = 'hell';
    save.bestTimes.hell = 25 * 60;
    save.gold = 1000;
    const first = gambleFor(save, 'barbarian');
    const again = rerollGamble(save, 'barbarian');
    expect(save.gambleByClass.barbarian).toBe(again);
    expect(gambleFor(save, 'barbarian')).toBe(again);
    expect(again).toHaveLength(first.length);
    expect(again.some((item) => first.some((was) => was.id === item.id))).toBe(false);
    expect(again.map((item) => item.base)).not.toEqual(first.map((item) => item.base));
    for (const type of ['ring', 'amulet'] as const) expect(again.some((item) => item.type === type)).toBe(true);
    // Free, and the class's level for its prices is as it was.
    expect(save.gold).toBe(1000);
    const { clvl } = gambleLevel(save, 'barbarian');
    const ring = (offer: typeof first) => offer.find((item) => item.type === 'ring')!;
    expect(gamblePrice(ring(again), clvl)).toBe(gamblePrice(ring(first), clvl));
    // Another class's offer stays.
    const sorceress = gambleFor(save, 'sorceress');
    rerollGamble(save, 'barbarian');
    expect(gambleFor(save, 'sorceress')).toBe(sorceress);
    useItemStats(null);
  });
});
