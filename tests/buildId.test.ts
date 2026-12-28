// Build numbers (tools/build-id.ts): the day and its count, and the app version Windows can hold.
import { describe, expect, test } from 'vitest';
import { fromSemver, nextId, semver, today } from '../tools/build-id.ts';

describe('build numbers', () => {
  test("a day's first build is .1, then one past the highest", () => {
    expect(nextId('20261014', [])).toBe('20261014.1');
    expect(nextId('20261014', ['build/20261014.1', 'build/20261014.3', 'build/20261013.9', ''])).toBe('20261014.4');
  });

  test('the date is the builder\'s local day', () => {
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe('20260105');
  });

  test('the app version keeps each part under Windows\' 65535', () => {
    expect(semver('20261014.1')).toBe('2026.1014.1');
    expect(semver('20260105.12')).toBe('2026.105.12');
    expect(semver('dev')).toBe('0.0.0');
  });

  test('a version reads back as its build, for the update notice', () => {
    expect(fromSemver('2026.1015.1')).toBe('20261015.1');
    expect(fromSemver(semver('20260105.12'))).toBe('20260105.12');
    expect(fromSemver('1.2.3-beta')).toBeNull();
  });

  test('later builds have higher versions, as the updater compares them (semver: major, minor, patch)', () => {
    const order = (id: string) => semver(id).split('.').map(Number);
    const newer = (a: string, b: string) => {
      const [x, y] = [order(a), order(b)];
      const i = x.findIndex((part, j) => part !== y[j]);
      return i >= 0 && x[i] > y[i];
    };
    expect(newer('20261015.1', '20261014.3')).toBe(true);
    expect(newer('20261014.10', '20261014.9')).toBe(true);
    expect(newer('20261101.1', '20260930.4')).toBe(true);
    expect(newer('20270101.1', '20261231.9')).toBe(true);
    expect(newer('20261014.3', '20261015.1')).toBe(false);
  });
});
