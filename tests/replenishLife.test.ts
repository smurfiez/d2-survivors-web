// Replenish Life (HOR-980): the level-up card and Charsi's ranks, this game's own, against D2's Replenish Life, which is
// an item's: a flat N/256 of a point of life every frame (D2Game EVENTS_HpRegen adds itemstatcost.txt's hpregen, which
// has no ValShift, to hitpoints, which has 8), 25 frames a second. Gear's keeps HOR-164's third of a life a point.
import { describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals, type Item } from '../src/game/items.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { applyPowerUps, CHARSI_REGEN, endlessView, POWER_UPS, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { CARD_REGEN, PASSIVES } from '../src/game/upgrades.ts';

/** D2's Replenish Life +N in this game's life a second: N/256 of a point a frame, 25 frames a second, LIFE_SCALE's life. */
const d2Regen = (points: number) => (points * 25 * LIFE_SCALE) / 256;
// magicsuffix.txt group 19's (1.14d): of Regrowth +6-10, of Revivification +11-15, D2's best.
const REGROWTH = [6, 10];
const REVIVIFICATION = 15;

const save = (changes: Partial<Save> = {}): Save => ({
  version: 8,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

const hero = () => newPlayer('sorceress', {} as HeroView);

describe('the Replenish Life card', () => {
  test('heals 0.5 life a second a level: its five levels, 2.5, stay under D2\'s best affix at D2\'s rate', () => {
    const p = hero();
    const card = PASSIVES.replenish;
    card.apply(p, 1, 0);
    expect(p.regen).toBeCloseTo(0.5);
    card.apply(p, 5, 1);
    expect(p.regen).toBeCloseTo(2.5);
    expect(p.regen).toBeLessThan(d2Regen(REVIVIFICATION));
    // And back down as a level goes (gear's +skills never reach it, but a passive's apply runs both ways).
    card.apply(p, 3, 5);
    expect(p.regen).toBeCloseTo(1.5);
  });

  test('its card says so', () => {
    expect(CARD_REGEN).toBe(0.5);
    // And 0.2% of her maximum life a second a level since HOR-8669.
    expect(PASSIVES.replenish.describe).toBe('Regenerate 0.5 life and 0.2% of maximum life per second');
    expect(PASSIVES.replenish.at?.(5)).toBe('Regenerate 2.5 life and 1% of maximum life per second');
  });
});

describe("Charsi's Replenish Life", () => {
  test("gives 0.25 life a second a rank: her five ranks, 1.25, are what D2's of Regrowth gives", () => {
    const p = hero();
    applyPowerUps(save({ ranks: { replenish: POWER_UPS.replenish.maxRank } }), p);
    expect(CHARSI_REGEN).toBe(0.25);
    expect(p.regen).toBeCloseTo(1.25);
    expect(p.regen).toBeGreaterThanOrEqual(d2Regen(REGROWTH[0]));
    expect(p.regen).toBeLessThanOrEqual(d2Regen(REGROWTH[1]));
  });

  test('her ranks past the maximum give their share of a rank of it', () => {
    const p = hero();
    const s = save({ ranks: { replenish: 5 }, extraRanks: { replenish: 1 } });
    applyPowerUps(s, p);
    // The first past the maximum is worth a fifth of a rank (meta.ts extraRankWorth).
    expect(p.regen).toBeCloseTo(1.25 + 0.25 * 0.2);
    expect(endlessView(s, 'replenish')).toEqual({ extra: 1, whole: '+1.3 life per second', total: '+0.05 life per second', next: '+0.04 life per second' });
    expect(POWER_UPS.replenish.describe).toBe('+0.25 life per second per rank');
  });

  test("with the card at its five levels, under twice D2's best affix (they were 2.6 times it)", () => {
    const p = hero();
    applyPowerUps(save({ ranks: { replenish: 5 } }), p);
    PASSIVES.replenish.apply(p, 5, 0);
    expect(p.regen).toBeCloseTo(3.75);
    expect(p.regen / d2Regen(REVIVIFICATION)).toBeLessThan(2);
  });
});

describe("gear's Replenish Life (D2's rule: flat life a second)", () => {
  test('stays a third of a life a point, as HOR-164 tuned it', () => {
    const amulet: Item = { id: 'a', base: 'Amulet', type: 'amulet', rarity: 'magic', name: 'Amulet of Revivification', level: 38, mods: [{ stat: 'replenishLife', value: REVIVIFICATION }] };
    expect(gearTotals({ amulet }).regen).toBeCloseTo(5);
  });
});
