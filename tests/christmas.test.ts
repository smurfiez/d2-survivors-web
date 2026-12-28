// The Christmas event (HOR-9085): its dates (christmas.ts, HOR-9086), the camp's steady snow (weather.ts christmasSky)
// and its tree's art and lights (christmasTree.ts, HOR-9087).
import { describe, expect, test } from 'vitest';
import { christmasLook, christmasOn, christmasOpen, utcDay } from '../src/game/christmas.ts';
import { bulbSpots, christmasArt, type TreeManifest, type TreeSheet } from '../src/game/christmasTree.ts';
import { CHRISTMAS_FLAKES, christmasSky, Storm, Weather } from '../src/game/weather.ts';

describe('the dates', () => {
  test('6 December to 1 January, both whole days, over the new year', () => {
    expect(christmasOn({ month: 12, day: 5 })).toBe(false);
    expect(christmasOn({ month: 12, day: 6 })).toBe(true);
    expect(christmasOn({ month: 12, day: 25 })).toBe(true);
    expect(christmasOn({ month: 12, day: 31 })).toBe(true);
    expect(christmasOn({ month: 1, day: 1 })).toBe(true);
    expect(christmasOn({ month: 1, day: 2 })).toBe(false);
    expect(christmasOn({ month: 7, day: 4 })).toBe(false);
  });

  test("a stamp's UTC day, whatever the machine's time zone", () => {
    expect(utcDay(Date.UTC(2026, 11, 5, 23, 59))).toEqual({ month: 12, day: 5 });
    expect(utcDay(Date.UTC(2026, 11, 6, 0, 0))).toEqual({ month: 12, day: 6 });
    expect(utcDay(Date.UTC(2027, 0, 1, 23, 59))).toEqual({ month: 1, day: 1 });
  });

  test('the camp looks it on its dates, or always with the knob', () => {
    expect(christmasLook(false, new Date(2026, 11, 4))).toBe(false);
    expect(christmasLook(true, new Date(2026, 11, 4))).toBe(true);
    expect(christmasLook(false, new Date(2026, 11, 24))).toBe(true);
  });

  test("the tree's present and Kashya's Frost Grump open by the UTC day, as the server decides them, or with the knob", () => {
    // 1 January 23:00 in UTC-8 is already 2 January in UTC: shut, as the server's stamp would be.
    expect(christmasOpen(false, Date.UTC(2027, 0, 2, 7))).toBe(false);
    expect(christmasOpen(false, Date.UTC(2027, 0, 1, 23, 59))).toBe(true);
    // 6 December 08:00 in UTC+9 is still 5 December in UTC.
    expect(christmasOpen(false, Date.UTC(2026, 11, 5, 23))).toBe(false);
    expect(christmasOpen(false, Date.UTC(2026, 11, 6, 0))).toBe(true);
    expect(christmasOpen(true, Date.UTC(2026, 6, 1))).toBe(true);
  });
});

describe("the camp's snow", () => {
  test('falls at once and never stops: no storm cycle', () => {
    const sky = christmasSky();
    const storm = new Storm(() => 0.5);
    for (let t = 0; t < 3600; t += 7) {
      storm.step(7, sky);
      expect(storm.count(sky)).toBe(CHRISTMAS_FLAKES);
      expect(storm.snows(sky)).toBe(true);
    }
  });

  test('is snow, silent, never rain', () => {
    const weather = new Weather(() => 0.5);
    weather.step(1, christmasSky(), { width: 800, height: 600, dx: 0, dy: 0 });
    expect(weather.snow).toBe(true);
    expect(weather.rain).toBe(0);
    expect(weather.fall.count).toBe(CHRISTMAS_FLAKES);
    expect(weather.fall.snow).toBe(true);
  });
});

const sheet = (x: number, frameHeight: number): TreeSheet => ({ page: 0, x, y: 0, frameWidth: 50, frameHeight, originX: 25, originY: frameHeight - 4 });

describe("the tree's art", () => {
  const manifest: TreeManifest = {
    sets: {
      snowfield: {
        pages: ['scenery/snowfield-0.png'],
        stamps: {
          rows: [
            { stamps: [{ pieces: [{ layer: 'floor', prop: sheet(0, 400) }, { layer: 'wall', prop: sheet(10, 170) }] }] },
            { stamps: [{ pieces: [{ layer: 'wall', prop: sheet(20, 334) }, { layer: 'shadow', prop: sheet(30, 500) }] }] },
          ],
        },
      },
      moor: { pages: ['scenery/moor-0.png', 'scenery/moor-1.png'], chests: [{ prop: { ...sheet(40, 30), page: 1 } }] },
    },
  };

  test("the pine is the snowfield stamps' tallest wall piece; the presents are the Blood Moor's chests", () => {
    const art = christmasArt(manifest)!;
    expect(art.pine).toEqual({ page: 'scenery/snowfield-0.png', sheet: sheet(20, 334) });
    expect(art.chests).toEqual([{ page: 'scenery/moor-1.png', sheet: { ...sheet(40, 30), page: 1 } }]);
  });

  test('no tree without the snowfield\'s stamps (an older extraction), and no presents without the moor\'s chests', () => {
    expect(christmasArt(null)).toBeNull();
    expect(christmasArt({ sets: { snowfield: { pages: [] } } })).toBeNull();
    expect(christmasArt({ sets: { snowfield: manifest.sets.snowfield } })!.chests).toEqual([]);
  });

  test('the lights hang in the cone of its boughs, every colour, top to bottom', () => {
    let state = 7;
    const random = () => ((state = (state * 16807) % 2147483647) / 2147483647);
    const spots = bulbSpots(26, random);
    expect(spots).toHaveLength(26);
    for (const spot of spots) {
      expect(spot.y).toBeLessThan(-60);
      expect(spot.y).toBeGreaterThan(-310);
      // Narrower the higher it hangs.
      const down = (spot.y + 296) / 226;
      expect(Math.abs(spot.x)).toBeLessThanOrEqual(6 + 62 * Math.max(0, down) + 8);
    }
    expect(new Set(spots.map((s) => s.color)).size).toBe(4);
    expect(spots[0].y).toBeLessThan(spots[25].y);
  });
});
