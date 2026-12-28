// HOR-4672: the top-left corner's portraits and build strip never reach the run's clock. A Hell build's strip past a
// mercenary and three summons ran under a Terror tier's "0:35 / 10:00", and a Druid's five summons' portraits after his
// reached it themselves. The strip stands beside the portraits while it ends clear of it, else under them.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { cornerLayout } from '../src/game/d2hud.ts';

// The frame's pixels: the corner's edge 6, a portrait 46 at 52 a step, a slot 24 with a pixel between, the clock from 308.
const CLOCK = 308;
const right = (merc: boolean, pets: number, slots: number) => {
  const { petCols, under } = cornerLayout(merc, pets, slots);
  const cols = slots > 8 ? 5 : slots;
  const strip = cols * 24 + (cols - 1);
  const portraits = 6 + (Number(merc) + Math.min(pets, petCols)) * 52 - 6;
  return { portraits, strip: (under ? 6 : portraits + 6) + strip };
};

describe('the corner', () => {
  test('nothing reaches the clock, for any portraits and Normal, Nightmare or Hell slots', () => {
    for (const merc of [false, true])
      for (let pets = 0; pets <= 8; pets++)
        for (const slots of [6, 8, 10]) {
          const { portraits, strip } = right(merc, pets, slots);
          expect(portraits, `${merc} ${pets} ${slots}`).toBeLessThan(CLOCK);
          expect(strip, `${merc} ${pets} ${slots}`).toBeLessThan(CLOCK);
        }
  });

  test('the strip stays beside them where it fits, as before: a mercenary alone, or with a summon on Normal', () => {
    expect(cornerLayout(true, 0, 10).under).toBe(false);
    expect(cornerLayout(true, 0, 8).under).toBe(false);
    expect(cornerLayout(true, 1, 6).under).toBe(false);
    expect(cornerLayout(false, 3, 10).under).toBe(false);
  });

  test("past them it goes under: the report's Hell build with three summons, Nightmare's eight with one", () => {
    expect(cornerLayout(true, 3, 10)).toEqual({ petCols: 4, under: true, top: 58 });
    expect(cornerLayout(true, 1, 8)).toEqual({ petCols: 4, under: true, top: 58 });
  });

  test("a Druid's five portraits after his wrap to a second row, and the strip goes under both", () => {
    expect(cornerLayout(true, 5, 10)).toEqual({ petCols: 4, under: true, top: 110 });
    expect(cornerLayout(false, 5, 10).petCols).toBe(5);
  });

  test('style.css wraps the portraits at --pet-cols and puts the strip at --strip-top', () => {
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toMatch(/\.d2ui #pets \{\s*display: grid;\s*grid-template-columns: repeat\(var\(--pet-cols, 5\), 46px\);/);
    expect(css).toMatch(/html:not\(\.portrait\) \.d2ui\.strip-under #build \{\s*left: 6px;\s*top: var\(--strip-top\);/);
  });
});
