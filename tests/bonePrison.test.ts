// HOR-920: Diablo's Bone Prison stood its four pieces 46 px out on the diagonals, each round the wrong way, so the tusks
// scattered wide of the hero. D2 raises boneprison1-4 a subtile off on each diagonal of its floor (bonePrison.ts).
import { describe, expect, test } from 'vitest';
import { prisonSpots } from '../src/game/bonePrison.ts';

describe("a Bone Prison's pieces stand where D2 raises them (HOR-920)", () => {
  test('boneprison1 in front, 2 to the right, 3 behind and 4 to the left, a subtile off', () => {
    expect(prisonSpots(100, 200)).toEqual([
      { x: 100, y: 216 },
      { x: 132, y: 200 },
      { x: 100, y: 184 },
      { x: 68, y: 200 },
    ]);
  });

  test('round a bigger monster they stand further apart, the same way round', () => {
    const [front, right, back, left] = prisonSpots(0, 0, 2);
    expect(front).toEqual({ x: 0, y: 32 });
    expect(right).toEqual({ x: 64, y: 0 });
    expect(back).toEqual({ x: 0, y: -32 });
    expect(left).toEqual({ x: -64, y: 0 });
  });
});
