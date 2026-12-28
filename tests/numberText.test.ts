// HOR-9160: one rule for every number a player reads: short past a thousand with k, M, B and T (never past T) and two
// decimals, whole with thousands marks, in the marks of the player's region.
import { afterEach, describe, expect, it } from 'vitest';
import { fitNumber, marksOf, readNumber, setNumberLocale, shortNumber, wholeNumber } from '../src/game/numberText.ts';

afterEach(() => setNumberLocale('en'));

describe('shortNumber', () => {
  it('writes whole numbers under a thousand, then a unit with up to two decimals, no trailing zeros', () => {
    expect([0, 7.4, 950, 999.4].map(shortNumber)).toEqual(['0', '7', '950', '999']);
    expect([1000, 1234, 12_740, 345_420, 345_000].map(shortNumber)).toEqual(['1k', '1.23k', '12.74k', '345.42k', '345k']);
    expect([1_500_000, 12_636_248_000, 4_164_931_000_000].map(shortNumber)).toEqual(['1.5M', '12.64B', '4.16T']);
  });

  it('never writes a thousand of a unit: it takes the next one', () => {
    expect([999.6, 999_999, 999_996_000, 999_999_999_999].map(shortNumber)).toEqual(['1k', '1M', '1B', '1T']);
  });

  it('never goes past T: the trillions grow, with their thousands marks', () => {
    expect([4_164_931_000_000_000, 2.5e18].map(shortNumber)).toEqual(['4,164.93T', '2,500,000T']);
  });

  it('keeps a sign and passes infinities through', () => {
    expect([-1234, -0.2, Infinity].map(shortNumber)).toEqual(['-1.23k', '0', 'Infinity']);
  });

  it('every power of ten up to T lands on a whole unit, never "1000k" or "0.1M"', () => {
    for (let p = 3; p <= 14; p++) expect(shortNumber(10 ** p)).toMatch(/^(1|10|100)[kMBT]$/);
  });
});

describe('wholeNumber', () => {
  it('writes thousands marks', () => {
    expect([0, 950, 1280, 1_670_606, 12_636_248_000].map(wholeNumber)).toEqual(['0', '950', '1,280', '1,670,606', '12,636,248,000']);
    expect([-1280.4, 999.5].map(wholeNumber)).toEqual(['-1,280', '1,000']);
  });
});

describe('fitNumber', () => {
  it('is whole while it fits its digits, short past them', () => {
    expect([9876, 12_345, 234_567].map((n) => fitNumber(n, 4))).toEqual(['9,876', '12.35k', '234.57k']);
    expect(fitNumber(1_670_606, 7)).toBe('1,670,606');
  });
});

describe("the player's region", () => {
  it("takes the region's decimal mark, and the other one for thousands", () => {
    expect(marksOf('en-US')).toEqual({ decimal: '.', group: ',' });
    expect(marksOf('es-ES')).toEqual({ decimal: ',', group: '.' });
    expect(marksOf('de-DE')).toEqual({ decimal: ',', group: '.' });
    // French groups with a narrow space, which D2's fonts lack: the dot instead.
    expect(marksOf('fr-FR')).toEqual({ decimal: ',', group: '.' });
    expect(marksOf('ko-KR')).toEqual({ decimal: '.', group: ',' });
    expect(marksOf('not a locale')).toEqual({ decimal: '.', group: ',' });
  });

  it('writes a Spanish computer\'s numbers in its marks', () => {
    setNumberLocale('es-ES');
    expect([shortNumber(4_164_931_000_000), shortNumber(12_740), wholeNumber(1_670_606), fitNumber(9876, 4)]).toEqual(['4,16T', '12,74k', '1.670.606', '9.876']);
    expect(shortNumber(4_164_931_000_000_000)).toBe('4.164,93T');
  });
});

describe('readNumber', () => {
  it('reads back what the game writes in either marks, and the older text', () => {
    expect(['1,670,606', '1.670.606', '73.5k', '6505k', '6,505k', '1.5m', '12.64B', '12,64B', '4.16T', '4,16T', '9.876', 'n/a'].map(readNumber)).toEqual([
      1_670_606, 1_670_606, 73_500, 6_505_000, 6_505_000, 1_500_000, 12_640_000_000, 12_640_000_000, 4_160_000_000_000, 4_160_000_000_000, 9876, null,
    ]);
  });

  it('round-trips every short number to within its rounding, in both marks', () => {
    for (const locale of ['en', 'es']) {
      setNumberLocale(locale);
      for (const n of [1234, 56_789, 1.5e6, 7.77e9, 4.16e12, 3.3e15]) expect(Math.abs(readNumber(shortNumber(n))! / n - 1)).toBeLessThan(0.01);
    }
  });
});
