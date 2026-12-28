import { describe, expect, test } from 'vitest';
import { BELT_COLUMNS, beltRows, newBelt, resize, stow, take, type Belt } from '../src/game/belt.ts';

/** How many potions each column holds, left to right. */
const depths = (belt: Belt) => belt.columns.map((c) => c.length);

describe('beltRows', () => {
  test('without a belt D2 has one row', () => {
    expect(beltRows(undefined)).toBe(1);
  });

  test("belts.txt's depths for the belts listed", () => {
    expect(beltRows('Sash')).toBe(2);
    expect(beltRows('Light Belt')).toBe(2);
    expect(beltRows('Belt')).toBe(3);
    expect(beltRows('Heavy Belt')).toBe(3);
    expect(beltRows('Spiderweb Sash')).toBe(4);
  });

  test('a belt not listed is four deep', () => {
    expect(beltRows('Mithril Coil')).toBe(4);
  });
});

describe('stow', () => {
  test('a new belt is four empty columns', () => {
    expect(depths(newBelt(2))).toEqual([0, 0, 0, 0]);
    expect(BELT_COLUMNS).toBe(4);
  });

  test('a potion stacks on a column of its kind before starting another', () => {
    const belt = newBelt(3);
    for (let i = 0; i < 4; i++) expect(stow(belt, 'potion')).toBe(true);
    expect(depths(belt)).toEqual([3, 1, 0, 0]);
  });

  test('a column holds one kind', () => {
    const belt = newBelt(4);
    stow(belt, 'potion');
    stow(belt, 'rejuvenation');
    stow(belt, 'potion');
    expect(belt.columns).toEqual([['potion', 'potion'], ['rejuvenation'], [], []]);
  });

  test('a column of its kind with room comes before an empty one to its left', () => {
    const belt = newBelt(2);
    stow(belt, 'potion');
    stow(belt, 'rejuvenation');
    take(belt, 0);
    stow(belt, 'rejuvenation');
    expect(belt.columns).toEqual([[], ['rejuvenation', 'rejuvenation'], [], []]);
  });

  test('a full belt takes nothing more and stays as it was', () => {
    const belt = newBelt(1);
    for (let i = 0; i < 4; i++) stow(belt, 'potion');
    expect(stow(belt, 'potion')).toBe(false);
    expect(stow(belt, 'rejuvenation')).toBe(false);
    expect(depths(belt)).toEqual([1, 1, 1, 1]);
  });

  test("full columns of one kind leave no room for it, though another kind's column has some", () => {
    const belt = newBelt(2);
    for (const kind of ['potion', 'potion', 'potion', 'potion', 'potion', 'potion', 'rejuvenation'] as const) stow(belt, kind);
    expect(stow(belt, 'potion')).toBe(false);
    expect(stow(belt, 'rejuvenation')).toBe(true);
  });
});

describe('take', () => {
  test('takes the bottom potion and the rest slide down', () => {
    const belt = newBelt(3);
    stow(belt, 'potion');
    stow(belt, 'potion');
    expect(take(belt, 0)).toBe('potion');
    expect(depths(belt)).toEqual([1, 0, 0, 0]);
  });

  test('an empty column, or one that is not there, gives nothing', () => {
    const belt = newBelt(2);
    expect(take(belt, 0)).toBeNull();
    expect(take(belt, 4)).toBeNull();
    expect(take(belt, -1)).toBeNull();
  });
});

describe('resize', () => {
  test('a shallower belt spills the potions above its rows, from every column', () => {
    const belt = newBelt(4);
    for (let i = 0; i < 4; i++) stow(belt, 'potion');
    for (let i = 0; i < 3; i++) stow(belt, 'rejuvenation');
    expect(resize(belt, 2)).toEqual(['potion', 'potion', 'rejuvenation']);
    expect(depths(belt)).toEqual([2, 2, 0, 0]);
    expect(belt.rows).toBe(2);
  });

  test('a deeper belt spills nothing and stacks higher', () => {
    const belt = newBelt(1);
    stow(belt, 'potion');
    expect(resize(belt, 3)).toEqual([]);
    stow(belt, 'potion');
    expect(depths(belt)).toEqual([2, 0, 0, 0]);
  });
});
