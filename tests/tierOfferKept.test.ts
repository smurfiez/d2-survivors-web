// A tier offer clicked while a tier run is saved (HOR-2394): the saved run is lost as a death (the tier down one, D2's
// 10%), and the offer clicked is the one played, at the tier the death leaves open, never one the death rolled anew.
// Wirt's Leg is used up only as the farm is what begins.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { takeOffer } from '../src/game/cowLevel.ts';
import { xpForLevel } from '../src/game/experience.ts';
import { isWirtsLeg, wirtsLeg } from '../src/game/items.ts';
import { bankHero, keptHero, type Save } from '../src/game/meta.ts';
import { beginTier, farmOf, farmOffer, freshTierHero, openTerror, terrorOf, tierCleared, tierLeft, TERROR_OFFERS, type TerrorOffer } from '../src/game/terror.ts';
import { validAffixes } from '../src/game/terrorAffixes.ts';
import { seedRandom } from './random.ts';

const save0 = (cls: ClassName): Save => ({
  version: 10,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: { [cls]: 'hell' },
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
});

/** A save with `cls`'s tiers open at `tier` and a tier run of its first offer saved (Save and Exit kept it). */
function saved(tier: number, cls: ClassName = 'sorceress') {
  const save = save0(cls);
  bankHero(save, freshTierHero(cls));
  openTerror(save, cls);
  for (let t = 1; t < tier; t++) tierCleared(save, cls, t);
  beginTier(save, cls, 0);
  tierLeft(save, cls);
  return save;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** The offers stand as the panel needs them: three, each a different act, one farm at most. */
function wellFormed(offers: TerrorOffer[], tier: number) {
  expect(offers).toHaveLength(TERROR_OFFERS);
  expect(new Set(offers.filter((o) => !o.cow).map((o) => o.act)).size).toBe(offers.filter((o) => !o.cow).length);
  expect(offers.filter((o) => o.cow).length).toBeLessThanOrEqual(1);
  for (const offer of offers) {
    expect(offer.tier).toBe(tier);
    expect(validAffixes(offer.affixes, tier)).toBe(true);
  }
}

describe('an offer clicked over a saved tier run (HOR-2394)', () => {
  test('at tier 1, the run played is the offer clicked, exactly; the death still costs its 10%', () => {
    for (let seed = 0; seed < 20; seed++) {
      seedRandom(seed);
      const save = saved(1);
      const hero = keptHero(save, 'sorceress')!;
      hero.run.level = 90;
      hero.run.xp = xpForLevel(90) * 0.5;
      const clicked = clone(terrorOf(save, 'sorceress')!.offers);
      for (const index of [1, 2]) {
        const s = clone(save);
        const offer = beginTier(s, 'sorceress', index)!;
        const record = terrorOf(s, 'sorceress')!;
        expect(offer).toEqual(clicked[index]);
        expect(record.offers[record.playing!]).toEqual(clicked[index]);
        expect(record.open).toBe(1);
        wellFormed(record.offers, 1);
        expect(keptHero(s, 'sorceress')!.run.xp).toBeCloseTo(xpForLevel(90) * 0.4, 6);
      }
    }
  });

  test('higher up, the tier drops one and the offer clicked is played there: its act, farm and what affixes fit kept', () => {
    for (let seed = 0; seed < 30; seed++) {
      seedRandom(seed);
      // Tier 6 down to 5 (the same count of affixes), and 5 down to 4 (one fewer).
      for (const tier of [6, 5]) {
        const save = saved(tier);
        const clicked = clone(terrorOf(save, 'sorceress')!.offers[2]);
        const offer = beginTier(save, 'sorceress', 2)!;
        const record = terrorOf(save, 'sorceress')!;
        expect(record.open).toBe(tier - 1);
        expect(record.offers[record.playing!]).toBe(offer);
        expect([offer.act, !!offer.cow, offer.tier]).toEqual([clicked.act, !!clicked.cow, tier - 1]);
        wellFormed(record.offers, tier - 1);
        // Every affix it holds the clicked offer held, but for one rolled where one couldn't stay.
        const foreign = offer.affixes.filter((id) => !clicked.affixes.includes(id));
        expect(foreign.length).toBeLessThanOrEqual(1);
        if (tier === 6) expect(offer.affixes.filter((id) => clicked.affixes.includes(id)).length).toBeGreaterThanOrEqual(clicked.affixes.length - 1);
      }
    }
  });

  test('with no tier run saved, an offer is taken as it is, and nothing is lost', () => {
    seedRandom(4);
    const save = saved(3);
    // The saved run cleared instead: no run under way.
    tierCleared(save, 'sorceress', 3);
    const before = clone(terrorOf(save, 'sorceress')!);
    expect(beginTier(save, 'sorceress', 1)).toEqual(before.offers[1]);
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: before.open, offers: before.offers, playing: 1 });
  });
});

describe("Wirt's Leg and the farm (HOR-2394, HOR-8155)", () => {
  /** A seed whose tier 1 offers are all acts, its hero carrying Wirt's Leg. */
  function legSave() {
    seedRandom(1);
    const save = saved(1);
    save.inventoryByClass.sorceress = [{ ...wirtsLeg(), at: { x: 0, y: 0 } }];
    return save;
  }
  const carries = (save: Save) => !!save.inventoryByClass.sorceress?.some(isWirtsLeg);

  test('the leg turns no offer into the farm: the last, clicked over a saved tier run, plays its act and keeps the leg', () => {
    const save = legSave();
    const last = TERROR_OFFERS - 1;
    expect(farmOffer(terrorOf(save, 'sorceress')!)).toBe(-1);
    const clicked = clone(terrorOf(save, 'sorceress')!.offers[last]);
    const offer = takeOffer(save, 'sorceress', last)!;
    expect(offer.cow).toBeUndefined();
    expect(offer.act).toBe(clicked.act);
    expect(offer.affixes).toEqual(clicked.affixes);
    expect(carries(save)).toBe(true);
  });

  test('a farm offer the save already holds, clicked over a saved tier run, is the farm played, and no leg goes', () => {
    const save = legSave();
    const record = terrorOf(save, 'sorceress')!;
    record.offers[0] = farmOf(record.offers[0]);
    const offer = takeOffer(save, 'sorceress', 0)!;
    expect(offer.cow).toBe(true);
    expect(terrorOf(save, 'sorceress')!.offers[terrorOf(save, 'sorceress')!.playing!]).toBe(offer);
    expect(carries(save)).toBe(true);
  });
});
