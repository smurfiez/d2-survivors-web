// HOR-993: past a normal player's kills a minute, the field's elite packs come by D2's farming curve (elitePacks.ts
// pacePay): a faster hero always finds more, but four times the pace finds 2.2 times the packs, not four, and no pace
// reaches three.
import { describe, expect, test } from 'vitest';
import { NORMAL_PACE, pacePay, paceShare } from '../src/game/elitePacks.ts';

describe("the field's elite packs by the hero's kill pace (elitePacks.ts)", () => {
  test('up to a normal pace, in proportion; past it, D2 farming\'s diminishing returns', () => {
    expect([0, 0.5, 1].map(pacePay)).toEqual([0, 0.5, 1]);
    expect(pacePay(2)).toBeCloseTo(5 / 3, 6);
    expect(pacePay(4)).toBeCloseTo(2.2, 6);
    expect(pacePay(9)).toBeCloseTo(2.6, 6);
    expect(pacePay(1e6)).toBeLessThan(3);
  });

  test('a faster pace never pays less, and the curve meets the line smoothly at a normal pace', () => {
    let last = 0;
    for (let x = 0; x <= 20; x += 0.05) {
      expect(pacePay(x)).toBeGreaterThanOrEqual(last);
      last = pacePay(x);
    }
    const slope = (pacePay(1.0001) - pacePay(1)) / 0.0001;
    expect(slope).toBeCloseTo(1, 2);
  });

  test("each monster sent brings its whole share up to a normal pace, less past it", () => {
    expect(paceShare(0.5)).toBe(1);
    expect(paceShare(1)).toBe(1);
    expect(paceShare(4)).toBeCloseTo(0.55, 6);
    expect(paceShare(9) * 9).toBeCloseTo(2.6, 6);
  });

  test('a normal pace for each difficulty and for a Terror tier', () => {
    expect(Object.keys(NORMAL_PACE).sort()).toEqual(['hell', 'nightmare', 'normal', 'terror']);
    for (const pace of Object.values(NORMAL_PACE)) expect(pace).toBeGreaterThan(100);
  });
});
