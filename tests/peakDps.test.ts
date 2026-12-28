// HOR-9422: the damage meter keeps the run's peak DPS, the highest its window's DPS read as each second turned, shown
// under the HUD's total and as the end screen table's last row. It holds as the DPS falls, and a new meter (a new run,
// the training ground's reset) starts it at 0. Display only: counting it changes no tally.
import { describe, expect, test } from 'vitest';
import { meterDealt, meterLines, meterPeak, newMeter, windowDps } from '../src/game/damageMeter.ts';
import { peakCells } from '../src/game/frontend/damageTable.ts';
import { setNumberLocale } from '../src/game/numberText.ts';
import type { Enemy, World } from '../src/game/types.ts';

const foe = { life: 1e12, rank: 'normal' } as unknown as Enemy;
const worldAt = (time: number) => ({ time, source: 'fireBolt', meter: newMeter(time) }) as unknown as World;

/** `perSecond` dealt in one hit at the middle of each second from `from` for `seconds`, the world's clock moving on. */
function deal(world: World, from: number, seconds: number, perSecond: number) {
  for (let t = from; t < from + seconds; t++) {
    world.time = t + 0.5;
    meterDealt(world, foe, perSecond);
  }
  world.time = from + seconds;
}

describe("the run's peak DPS", () => {
  test('rises with the DPS, holds as it falls, and never reads under the DPS beside it', () => {
    const world = worldAt(0);
    deal(world, 0, 10, 100);
    expect(meterPeak(world.meter, world.time)).toBeCloseTo(100, 6);
    deal(world, 10, 6, 500);
    expect(windowDps(world.meter!, world.time)).toBeGreaterThan(400);
    expect(meterPeak(world.meter, world.time)).toBeCloseTo(500, 6);
    // Quiet seconds: the DPS falls to 0, the peak stays.
    deal(world, 16, 10, 0);
    expect(windowDps(world.meter!, world.time)).toBe(0);
    expect(meterPeak(world.meter, world.time)).toBeCloseTo(500, 6);
    // Mid-second, a burst: the peak counts the second under way as the total does.
    world.time = 26.5;
    meterDealt(world, foe, 20_000);
    const now = windowDps(world.meter!, world.time);
    expect(meterPeak(world.meter, world.time)).toBeGreaterThanOrEqual(now);
  });

  test("one opening hit in a meter's first seconds, or one begun mid-second, sets no peak a full window doesn't reach", () => {
    // A run's first second: one big hit, then a steady 100 a second.
    const run = worldAt(0);
    run.time = 0.5;
    meterDealt(run, foe, 5000);
    run.time = 1.01;
    expect(meterPeak(run.meter, run.time)).toBe(0);
    deal(run, 1, 20, 100);
    // The hit's best full window: 5000 + 3 × 100 over 4 seconds, never 5000 over its one second.
    expect(meterPeak(run.meter, run.time)).toBeCloseTo((5000 + 300) / 4, 6);
    // A meter begun mid-second (a resumed run, a waypoint's): a hit a tenth of a second in isn't 10x its damage a second.
    const resumed = worldAt(10.9);
    resumed.time = 10.95;
    meterDealt(resumed, foe, 1000);
    resumed.time = 11.01;
    expect(meterPeak(resumed.meter, resumed.time)).toBe(0);
    deal(resumed, 11, 10, 0);
    expect(meterPeak(resumed.meter, resumed.time)).toBeLessThanOrEqual(1000 / 4 + 1e-9);
  });

  test('a new run, or the meter reset, starts it at 0', () => {
    const world = worldAt(0);
    deal(world, 0, 8, 1000);
    expect(meterPeak(world.meter, world.time)).toBeGreaterThan(0);
    world.meter = newMeter(world.time);
    expect(meterPeak(world.meter, world.time)).toBe(0);
    deal(world, 8, 6, 50);
    expect(meterPeak(world.meter, world.time)).toBeCloseTo(50, 6);
    expect(meterPeak(undefined, 0)).toBe(0);
  });

  test("whenever it's read: the same hits keep the same peak and the same tallies", () => {
    const read = worldAt(0);
    const unread = worldAt(0);
    for (let t = 0; t < 20; t++) {
      for (const w of [read, unread]) {
        w.time = t + 0.25;
        meterDealt(w, foe, (t % 7) * 300 + 10);
      }
      read.time = t + 0.9;
      meterPeak(read.meter, read.time);
    }
    for (const w of [read, unread]) w.time = 20;
    expect(meterPeak(read.meter, 20)).toBe(meterPeak(unread.meter, 20));
    expect(meterLines(read.meter, 20)).toEqual(meterLines(unread.meter, 20));
  });

  test("the end screen's row: its name and its number in the Per second column", () => {
    setNumberLocale('en');
    expect(peakCells(2_111_192)).toEqual(['Peak DPS', '', '', '2.11M']);
    setNumberLocale(null);
  });
});
