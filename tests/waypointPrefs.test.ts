// Pinned Terror tiers per class and the replay panel's direct tier input (QoL suite #6, src/game/waypointPrefs.ts).
import { describe, expect, test, vi } from 'vitest';
import {
  loadPinnedTiers,
  MAX_PINNED_TIERS,
  parseDirectTier,
  STORAGE_KEY,
  togglePinTier,
  visiblePinnedTiers,
} from '../src/game/waypointPrefs.ts';

const rawStore = (value: unknown) => localStorage.setItem(STORAGE_KEY, JSON.stringify(value));

describe('pinned tiers storage', () => {
  test('constant contract', () => {
    expect(MAX_PINNED_TIERS).toBe(4);
    expect(STORAGE_KEY).toBe('d2s:pinnedTiers');
  });

  test('absent, corrupt and non-object storage reads as empty', () => {
    expect(loadPinnedTiers('sorceress')).toEqual([]);
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadPinnedTiers('sorceress')).toEqual([]);
    localStorage.setItem(STORAGE_KEY, 'null');
    expect(loadPinnedTiers('sorceress')).toEqual([]);
    localStorage.setItem(STORAGE_KEY, '[]');
    expect(loadPinnedTiers('sorceress')).toEqual([]);
    rawStore({ sorceress: 'nope' });
    expect(loadPinnedTiers('sorceress')).toEqual([]);
    rawStore({ sorceress: { tiers: [5] } });
    expect(loadPinnedTiers('sorceress')).toEqual([]);
  });

  test('load sorts, dedupes, filters invalid tiers and caps at four', () => {
    rawStore({ sorceress: [250, 5, 100, 5, 0, -3, 1.5, '75', null, true, 999, 50, 10] });
    // Valid positive integers: 250, 5, 100, 999, 50, 10 -> sorted, first four after sort.
    expect(loadPinnedTiers('sorceress')).toEqual([5, 10, 50, 100]);
    rawStore({ amazon: [30, 1, 300, 30, 200] });
    expect(loadPinnedTiers('amazon')).toEqual([1, 30, 200, 300]);
    rawStore({ amazon: [10, 20, 30, 40, 50, 60] });
    expect(loadPinnedTiers('amazon')).toEqual([10, 20, 30, 40]);
  });

  test('pins are stored per class and toggles leave other classes intact', () => {
    expect(togglePinTier('sorceress', 100)).toEqual({ pinned: [100], added: true, full: false });
    expect(togglePinTier('amazon', 250)).toEqual({ pinned: [250], added: true, full: false });
    expect(loadPinnedTiers('sorceress')).toEqual([100]);
    expect(loadPinnedTiers('amazon')).toEqual([250]);

    expect(togglePinTier('sorceress', 50)).toEqual({ pinned: [50, 100], added: true, full: false });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ sorceress: [50, 100], amazon: [250] });

    expect(togglePinTier('sorceress', 100)).toEqual({ pinned: [50], added: false, full: false });
    expect(loadPinnedTiers('sorceress')).toEqual([50]);
    expect(loadPinnedTiers('amazon')).toEqual([250]);
  });

  test('a fifth pin is refused with full: true and nothing is persisted', () => {
    for (const tier of [40, 10, 30, 20]) {
      expect(togglePinTier('druid', tier)).toEqual({ pinned: expect.any(Array), added: true, full: false });
    }
    expect(loadPinnedTiers('druid')).toEqual([10, 20, 30, 40]);
    const stored = localStorage.getItem(STORAGE_KEY);
    expect(togglePinTier('druid', 50)).toEqual({ pinned: [10, 20, 30, 40], added: false, full: true });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(stored);
    expect(loadPinnedTiers('druid')).toEqual([10, 20, 30, 40]);

    // Unpinning still works while full, and frees a slot.
    expect(togglePinTier('druid', 20)).toEqual({ pinned: [10, 30, 40], added: false, full: false });
    expect(togglePinTier('druid', 50)).toEqual({ pinned: [10, 30, 40, 50], added: true, full: false });
  });

  test('an invalid tier is ignored by toggle', () => {
    togglePinTier('barbarian', 25);
    for (const bad of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(togglePinTier('barbarian', bad)).toEqual({ pinned: [25], added: false, full: false });
    }
    expect(loadPinnedTiers('barbarian')).toEqual([25]);
  });

  test('removing the last pin clears the stored key', () => {
    togglePinTier('paladin', 7);
    expect(togglePinTier('paladin', 7)).toEqual({ pinned: [], added: false, full: false });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  test('blocked storage is handled without throwing', () => {
    const getItem = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadPinnedTiers('sorceress')).toEqual([]);
    expect(visiblePinnedTiers('sorceress', 100)).toEqual([]);
    expect(togglePinTier('sorceress', 10)).toEqual({ pinned: [10], added: true, full: false });
    getItem.mockRestore();

    const before = localStorage.getItem(STORAGE_KEY);
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(togglePinTier('sorceress', 20)).toEqual({ pinned: [10, 20], added: true, full: false });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    setItem.mockRestore();
  });
});

describe('visiblePinnedTiers', () => {
  test('keeps only tiers the hero has cleared', () => {
    togglePinTier('sorceress', 300);
    togglePinTier('sorceress', 50);
    togglePinTier('sorceress', 100);
    togglePinTier('sorceress', 250);
    expect(loadPinnedTiers('sorceress')).toEqual([50, 100, 250, 300]);
    expect(visiblePinnedTiers('sorceress', 250)).toEqual([50, 100, 250]);
    expect(visiblePinnedTiers('sorceress', 49)).toEqual([]);
    expect(visiblePinnedTiers('sorceress', 100)).toEqual([50, 100]);
    expect(visiblePinnedTiers('sorceress', 1000)).toEqual([50, 100, 250, 300]);
  });

  test('non-finite maxCleared shows nothing', () => {
    togglePinTier('sorceress', 50);
    expect(visiblePinnedTiers('sorceress', Number.NaN)).toEqual([]);
    expect(visiblePinnedTiers('sorceress', Number.POSITIVE_INFINITY)).toEqual([]);
  });
});

describe('parseDirectTier', () => {
  test('accepts strict positive integers within maxCleared', () => {
    expect(parseDirectTier('1', 300)).toBe(1);
    expect(parseDirectTier('300', 300)).toBe(300);
    expect(parseDirectTier('150', 300)).toBe(150);
    expect(parseDirectTier('  42  ', 300)).toBe(42);
    expect(parseDirectTier('007', 300)).toBe(7);
  });

  test('rejects decimals, letters, empty strings, signs and out-of-range values', () => {
    for (const bad of ['', '   ', '0', '-1', '+5', '1.5', '12abc', 'abc', '1e2', '0x10', 'NaN', 'Infinity', '5,000']) {
      expect(parseDirectTier(bad, 300)).toBeNull();
    }
    expect(parseDirectTier('301', 300)).toBeNull();
    expect(parseDirectTier('5', 4)).toBeNull();
    expect(parseDirectTier('10', 5.5)).toBeNull();
    expect(parseDirectTier('5', 5.5)).toBe(5);
    expect(parseDirectTier('1', 0)).toBeNull();
    expect(parseDirectTier('1', -10)).toBeNull();
    expect(parseDirectTier('1', Number.NaN)).toBeNull();
    expect(parseDirectTier('1', Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseDirectTier('99999999999999999999', 1e30)).toBeNull();
  });
});
