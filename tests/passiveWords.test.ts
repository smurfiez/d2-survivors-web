// A passive's words at its level (HOR-1100): what `at` says at level 1 is its card's `describe`, where the two are worded
// alike, so the hover and the cards can't drift apart; and a level's figures never fall as it rises.
import { describe, expect, test } from 'vitest';
import './castWorld.ts';
import { PASSIVES } from '../src/game/upgrades.ts';

// Those whose describe adds "+x a level" to its first level's figure, which `at` sums instead.
const RESTATED = new Set(['shapeShifting', 'conviction', 'thorns', 'redemption', 'sanctuary']);

describe("passives' words at their level (HOR-1100)", () => {
  test("at level 1, a passive's `at` is its describe", () => {
    for (const [id, def] of Object.entries(PASSIVES)) if (def.at && !RESTATED.has(id)) expect(def.at(1), id).toBe(def.describe);
  });

  test('every figure in `at` stays or grows from one level to the next, past the maximum with gear too', () => {
    const figures = (text: string) => (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
    for (const [id, def] of Object.entries(PASSIVES)) {
      if (!def.at) continue;
      for (let l = 1; l < def.maxLevel + 3; l++) {
        const [now, next] = [figures(def.at(l)), figures(def.at(l + 1))];
        expect(next.length, id).toBe(now.length);
        next.forEach((n, i) => expect(n, `${id} ${l} → ${l + 1}`).toBeGreaterThanOrEqual(now[i]));
      }
    }
  });
});
