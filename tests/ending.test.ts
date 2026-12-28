import { describe, expect, test } from 'vitest';
import { flowParts } from '../src/game/ending.ts';

describe('flowParts', () => {
  test('one row when it fits', () => {
    expect(flowParts([50, 100, 80], 300)).toEqual([[0, 1, 2]]);
  });

  test('breaks between parts, never inside one', () => {
    expect(flowParts([50, 100, 80, 130], 200)).toEqual([[0, 1], [2], [3]]);
    expect(flowParts([60, 140, 100, 100], 200)).toEqual([[0, 1], [2, 3]]);
  });

  test('a part wider than the row has one to itself', () => {
    expect(flowParts([300, 20], 200)).toEqual([[0], [1]]);
    expect(flowParts([20, 300], 200)).toEqual([[0], [1]]);
  });
});
