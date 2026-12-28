// The Siege's pace (HOR-8155, src/game/siege/pace.ts): the curve through the endgame economy's fit at the Terror curve's
// tiers of equal life (HOR-8337), its inverse, the countdown to the next tier and a fast act's jump, The Infernal Siege's
// start on the same curve.
import { describe, expect, it } from 'vitest';
import { tierLifeD2, tierLifeScale } from '../src/leaderboard/rules.ts';
import { actJump, clockAt, curveAt, nextTierIn, SIEGE_PACE, startClock, tierAt } from '../src/game/siege/pace.ts';

const minutes = (m: number) => m * 60;
/** A minute of the measured fit's curve on the run's clock: the clock walks it at SIEGE_PACE.speed (HOR-8726). */
const fitMinutes = (m: number) => (m * 60) / SIEGE_PACE.speed;

describe("The Siege's curve", () => {
  it('walks the fit 1.25 times as fast (the owner, 28 Nov: "TZ progression in the siege is slow"): T150 at 9:36, T834 at 25:36', () => {
    expect(SIEGE_PACE.speed).toBe(1.25);
    expect(tierAt(minutes(9) + 36)).toBe(150);
    expect(tierAt(minutes(25) + 36)).toBe(834);
  });

  it('passes T20 at 4 min, T60 at 8, T150 at 12, then T298, 438, 570, 709 and 834 every four minutes to 32', () => {
    const anchors: [number, number][] = [
      [0, 1],
      [4, 20],
      [8, 60],
      [12, 150],
      [16, 298],
      [20, 438],
      [24, 570],
      [28, 709],
      [32, 834],
    ];
    for (const [m, tier] of anchors) expect(tierAt(fitMinutes(m))).toBe(tier);
    expect(SIEGE_PACE.curve).toEqual(anchors);
  });

  it("holds the endgame economy's fit's monster life at each anchor, on the Terror curve (HOR-8337)", () => {
    // The fit's tiers on D2's tables (17 Nov): each anchor is the deepest tier whose life on the curve is no more than
    // the fit's tier's on D2's tables, so the monsters at every anchor's minute are as tough as the fit measured.
    const fit = [1, 20, 60, 150, 300, 500, 800, 1300, 2000];
    SIEGE_PACE.curve.forEach(([, tier], i) => {
      expect(tierLifeScale(tier), `anchor ${i}`).toBeLessThanOrEqual(tierLifeD2(fit[i]) * (1 + 1e-9));
      expect(tierLifeScale(tier + 1), `anchor ${i}`).toBeGreaterThan(tierLifeD2(fit[i]));
    });
  });

  it('climbs straight in log tier between anchors (the record\'s table by minute), never back', () => {
    // Minutes 2, 6, 10, 14, 18, 22, 26 and 30 (docs/balance/2026-11-27-siege-against-the-boards.md).
    const table: [number, number][] = [[2, 4], [6, 35], [10, 95], [14, 211], [18, 361], [22, 500], [26, 636], [30, 769]];
    for (const [m, tier] of table) expect(Math.round(curveAt(fitMinutes(m))), `minute ${m}`).toBe(tier);
    let last = 0;
    for (let s = 0; s <= fitMinutes(40); s += 7) {
      const t = tierAt(s);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
  });

  it('makes its monsters tougher every stretch from T150: each four minutes at least doubles their life', () => {
    const past = SIEGE_PACE.curve.filter(([, t]) => t >= 150);
    for (let i = 1; i < past.length; i++) expect(tierLifeScale(past[i][1]) / tierLifeScale(past[i - 1][1])).toBeGreaterThan(2);
  });

  it('goes on past its last anchor at its last factor, to the top tier', () => {
    // 834 × (834 / 709)^(2/4) at minute 34.
    expect(Math.round(curveAt(fitMinutes(34)))).toBe(905);
    expect(tierAt(fitMinutes(10_000))).toBe(9999);
    expect(curveAt(-5)).toBe(1);
  });

  it('clockAt is its inverse: the first second a tier stands', () => {
    for (const tier of [1, 2, 20, 21, 59, 60, 100, 150, 287, 999, 1000, 1500, 2000, 2400]) {
      const at = clockAt(tier);
      expect(tierAt(at)).toBe(tier);
      if (at > 0) expect(tierAt(at - 0.01)).toBe(tier - 1);
    }
  });

  it('counts down to the next tier: "Terror 88 in 0:42"', () => {
    // At 0:00 Terror 1, ×20 in 240 s of the fit, 192 on the clock: Terror 2 at 192 × ln 2 / ln 20 s.
    expect(nextTierIn(0)).toBeCloseTo((192 * Math.log(2)) / Math.log(20), 6);
    const clock = fitMinutes(12);
    expect(tierAt(clock + nextTierIn(clock))).toBe(tierAt(clock) + 1);
    expect(tierAt(clock + nextTierIn(clock) - 0.01)).toBe(tierAt(clock));
  });
});

describe("a fast act's jump", () => {
  it('moves the clock 2 minutes on under 1:55, 1 under 2:05, none slower (measured, 18 Nov)', () => {
    expect(actJump(80)).toBe(120);
    expect(actJump(114.9)).toBe(120);
    expect(actJump(115)).toBe(60);
    expect(actJump(124.9)).toBe(60);
    expect(actJump(125)).toBe(0);
    expect(actJump(400)).toBe(0);
  });

  it('is read from the table, the fastest that applies, whatever its order', () => {
    expect(actJump(10, [{ under: 150, minutes: 2 }, { under: 90, minutes: 4 }])).toBe(240);
  });
});

describe('The Infernal Siege', () => {
  it('starts where the curve stands at Terror 300, on the same curve: harder at every same minute', () => {
    expect(SIEGE_PACE.infernalTier).toBe(300);
    const from = startClock(true);
    expect(tierAt(from)).toBe(SIEGE_PACE.infernalTier);
    expect(startClock(false)).toBe(0);
    for (const m of [0, 5, 10, 20]) expect(tierAt(from + minutes(m))).toBeGreaterThan(tierAt(minutes(m)));
  });
});
