// HOR-6534: the damage meter's `curses` line (classes/necromancer.ts runs its curses' upkeep under it, where Attract's
// and Confuse's monsters strike each other) is named by the curse the build holds, never Iron Maiden for a Necromancer
// who has none.
import { describe, expect, test } from 'vitest';
import { nameLine, sourceTree } from '../src/game/damageLines.ts';

const holding = (...ids: string[]) => (id: string) => ids.includes(id);

describe("the meter's curses line, by the curse that deals it (HOR-6534)", () => {
  test('a Necromancer with Attract and no Iron Maiden reads Attract', () => {
    expect(nameLine('curses', holding('attract', 'teeth'))).toEqual({ name: 'Attract', color: 'white' });
  });

  test('with Confuse alone it reads Confuse', () => {
    expect(nameLine('curses', holding('confuse')).name).toBe('Confuse');
  });

  test('with Iron Maiden alone it still reads Iron Maiden', () => {
    expect(nameLine('curses', holding('ironMaiden')).name).toBe('Iron Maiden');
  });

  test("Cain's One Tree counts it in the Curses tree either way", () => {
    expect(sourceTree('curses', 'necromancer', holding('attract'))).toBe(sourceTree('curses', 'necromancer', holding('ironMaiden')));
  });
});
