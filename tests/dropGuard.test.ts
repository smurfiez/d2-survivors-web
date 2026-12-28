import { describe, expect, test } from 'vitest';
import { dropTap, LEAVE_REACH, walkedOnto } from '../src/game/dropGuard.ts';

const REACH = 22;

describe('walkedOnto (HOR-213)', () => {
  test('gear on the floor is picked up once the hero is within reach', () => {
    const p = { dropped: false };
    expect(walkedOnto(p, REACH + 5, REACH)).toBe(false);
    expect(walkedOnto(p, REACH - 1, REACH)).toBe(true);
  });

  test('gear the hero dropped stays under her feet while she stands on it', () => {
    const p = { dropped: true };
    for (const d of [0, 1, REACH - 1, REACH, REACH + LEAVE_REACH]) expect(walkedOnto(p, d, REACH)).toBe(false);
    expect(p.dropped).toBe(true);
  });

  test('a step out of reach but not away still keeps it on the floor', () => {
    const p = { dropped: true };
    expect(walkedOnto(p, REACH + LEAVE_REACH / 2, REACH)).toBe(false);
    expect(walkedOnto(p, 0, REACH)).toBe(false);
    expect(p.dropped).toBe(true);
  });

  test('once she has walked away, walking back onto it picks it up', () => {
    const p = { dropped: true };
    expect(walkedOnto(p, REACH + LEAVE_REACH + 1, REACH)).toBe(false);
    expect(p.dropped).toBe(false);
    expect(walkedOnto(p, REACH + 10, REACH)).toBe(false);
    expect(walkedOnto(p, 3, REACH)).toBe(true);
  });
});

describe('dropTap (HOR-213)', () => {
  const ring = { name: 'Ring' };
  const helm = { name: 'Helm' };

  test('a mouse click outside drops at once', () => {
    expect(dropTap(ring, false, null)).toBe('drop');
  });

  test("a finger's first tap outside asks, the second drops", () => {
    expect(dropTap(ring, true, null)).toBe('ask');
    expect(dropTap(ring, true, ring)).toBe('drop');
  });

  test('a question about another item does not drop this one', () => {
    expect(dropTap(ring, true, helm)).toBe('ask');
  });
});
