import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  beltAutoRefill,
  loadBeltMix,
  missingForRefill,
  refillCost,
  saveBeltMix,
  setBeltAutoRefill,
} from '../src/game/beltPrefs.ts';
import { POTION_PRICE, type AkaraPotion } from '../src/game/akaraWares.ts';

const MIX_KEY = 'd2s:beltMix';
const AUTO_KEY = 'd2s:beltAutoRefill';

describe('Akara belt prefs: remembered mix', () => {
  beforeEach(() => {
    localStorage.removeItem(MIX_KEY);
  });
  afterEach(() => {
    localStorage.removeItem(MIX_KEY);
    vi.restoreAllMocks();
  });

  test('defaults to empty and stores per class independently', () => {
    expect(loadBeltMix('amazon')).toEqual([]);
    saveBeltMix('amazon', ['healing', 'antidote']);
    saveBeltMix('sorceress', ['healing', 'mana', 'mana']);
    expect(loadBeltMix('amazon')).toEqual(['healing', 'antidote']);
    expect(loadBeltMix('sorceress')).toEqual(['healing', 'mana', 'mana']);
    expect(loadBeltMix('druid')).toEqual([]);
  });

  test('drops invalid entries, keeps duplicates and order, and caps at 16', () => {
    saveBeltMix('paladin', ['healing', 'bogus' as AkaraPotion, 'thawing', 'healing', null as unknown as AkaraPotion]);
    expect(loadBeltMix('paladin')).toEqual(['healing', 'thawing', 'healing']);

    const full: AkaraPotion[] = Array.from({ length: 20 }, (_, i) => (i % 2 ? 'healing' : 'antidote'));
    saveBeltMix('barbarian', full);
    expect(loadBeltMix('barbarian')).toHaveLength(16);
    expect(loadBeltMix('barbarian')).toEqual(full.slice(0, 16));
  });

  test('corrupt or non-object storage falls back to empty', () => {
    localStorage.setItem(MIX_KEY, '{not json');
    expect(loadBeltMix('amazon')).toEqual([]);
    localStorage.setItem(MIX_KEY, JSON.stringify(['healing']));
    expect(loadBeltMix('amazon')).toEqual([]);
    localStorage.setItem(MIX_KEY, JSON.stringify({ amazon: 'nope' }));
    expect(loadBeltMix('amazon')).toEqual([]);
  });

  test('blocked storage does not throw on load or save', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadBeltMix('amazon')).toEqual([]);
    expect(() => saveBeltMix('amazon', ['healing'])).not.toThrow();
  });
});

describe('Akara belt prefs: auto-refill toggle', () => {
  beforeEach(() => {
    localStorage.removeItem(AUTO_KEY);
  });
  afterEach(() => {
    localStorage.removeItem(AUTO_KEY);
    vi.restoreAllMocks();
  });

  test('off by default, stored as 1/0', () => {
    expect(beltAutoRefill()).toBe(false);
    setBeltAutoRefill(true);
    expect(localStorage.getItem(AUTO_KEY)).toBe('1');
    expect(beltAutoRefill()).toBe(true);
    setBeltAutoRefill(false);
    expect(localStorage.getItem(AUTO_KEY)).toBe('0');
    expect(beltAutoRefill()).toBe(false);
  });

  test('blocked storage falls back to false and never throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(beltAutoRefill()).toBe(false);
    expect(() => setBeltAutoRefill(true)).not.toThrow();
  });
});

describe('missing refill diff', () => {
  test('buys only the deficit, in AKARA_POTIONS order, charging POTION_PRICE each', () => {
    expect(missingForRefill([], [], 4, 'amazon')).toEqual([]);
    const missing = missingForRefill(
      ['healing', 'healing', 'antidote'],
      ['antidote', 'antidote', 'healing', 'healing', 'healing', 'thawing'],
      4,
      'amazon',
    );
    expect(missing).toEqual(['healing', 'antidote', 'thawing']);
    expect(refillCost(missing)).toBe(3 * POTION_PRICE);
    expect(POTION_PRICE).toBe(1000);
  });

  test('reports nothing when the current belt already exceeds or meets the target', () => {
    expect(missingForRefill(['healing', 'healing', 'healing'], ['healing', 'antidote'], 4, 'barbarian')).toEqual(['antidote']);
    expect(missingForRefill(['healing', 'antidote', 'thawing'], ['healing'], 4, 'barbarian')).toEqual([]);
  });

  test('respects belt rows per column and four columns', () => {
    // One row deep: four columns hold four potions, the fifth is refused.
    expect(
      missingForRefill([], ['healing', 'healing', 'antidote', 'antidote', 'thawing'], 1, 'amazon'),
    ).toEqual(['healing', 'healing', 'antidote', 'antidote']);
    // Current potions consume room too: two rows deep, one healing already in the belt leaves room for seven more.
    const nineHealing = Array.from({ length: 9 }, () => 'healing' as const);
    expect(missingForRefill([], nineHealing, 2, 'sorceress')).toHaveLength(8);
    expect(missingForRefill(['healing'], nineHealing, 2, 'druid')).toHaveLength(7);
    expect(missingForRefill(Array.from({ length: 8 }, () => 'healing' as const), nineHealing, 2, 'druid')).toEqual([]);
    // One row deep: current healing plus two more healing and an antidote fill all four columns; thawing is refused.
    expect(
      missingForRefill(['healing'], ['healing', 'healing', 'healing', 'antidote', 'thawing'], 1, 'amazon'),
    ).toEqual(['healing', 'healing', 'antidote']);
    // Clamps bad depths safely: 0 acts as 1 row, 99 as 4.
    const fiveHealing = Array.from({ length: 5 }, () => 'healing' as const);
    expect(missingForRefill([], fiveHealing, 0, 'druid')).toHaveLength(4);
    const seventeenHealing = Array.from({ length: 17 }, () => 'healing' as const);
    expect(missingForRefill([], seventeenHealing, 99, 'druid')).toHaveLength(16);
  });

  test('mana is the Sorceress alone and is ignored in both current and target for other classes', () => {
    expect(missingForRefill([], ['healing', 'mana'], 4, 'necromancer')).toEqual(['healing']);
    expect(missingForRefill(['mana', 'mana'], ['mana', 'mana', 'healing'], 4, 'amazon')).toEqual(['healing']);
    expect(missingForRefill([], ['mana', 'mana'], 4, 'sorceress')).toEqual(['mana', 'mana']);
    expect(missingForRefill(['mana'], ['mana', 'mana', 'healing'], 4, 'sorceress')).toEqual(['healing', 'mana']);
  });

  test('non-Sorceress current mana still occupies belt columns during the refill fit check', () => {
    // Two rows deep: four mana fill two columns; only two columns remain for three distinct kinds.
    expect(
      missingForRefill(['mana', 'mana', 'mana', 'mana'], ['healing', 'antidote', 'thawing'], 2, 'barbarian'),
    ).toEqual(['healing', 'antidote']);
  });
});
