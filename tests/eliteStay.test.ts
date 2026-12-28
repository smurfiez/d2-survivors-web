// The act-end super uniques (HOR-1182): once the act boss was on its way (25 s before him), every elite past its first
// minute backed off, even mid-fight, and vanished with its loot. Act I's Smith comes at 5:45, 15 s before Andariel, and
// walked off about a minute later, unkilled; Ancient Kaa and the Council come 4 to 16 s before theirs. One the hero is
// on (hurt, in view) stays till it falls now, as D2's super uniques do, its art the bank's last call behind the boss's.
import { describe, expect, test } from 'vitest';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import { staying } from '../src/game/stage.ts';
import type { Enemy, World } from '../src/game/types.ts';

const world = (time: number) => ({ act: 0, actStart: 0, time, player: { x: 0, y: 0 }, view: { halfW: 640, halfH: 360 } }) as unknown as World;
const smith = (born: number, life: number, x = 100) => ({ rank: 'superUnique', born, life, maxLife: 1000, x, y: 0 }) as unknown as Enemy;

describe('an elite as the act boss comes', () => {
  // The Smith at 5:45; Andariel at 6:00; the boss "on its way" from 25 s before her.
  const BORN = 345;

  test('the Smith, being fought in view a minute on, with Andariel up: he stays', () => {
    const w = world(BORN + 70);
    expect(w.time).toBeGreaterThan(ACT_LENGTH);
    expect(staying(w, smith(BORN, 400), true)).toBe(true);
    // However long it takes.
    expect(staying(world(BORN + 300), smith(BORN, 400), true)).toBe(true);
  });

  test('one untouched, or left out of view, still makes room for the boss', () => {
    expect(staying(world(BORN + 70), smith(BORN, 1000), true)).toBe(false);
    expect(staying(world(BORN + 70), smith(BORN, 400, 5000), true)).toBe(false);
  });

  test('any elite in its first minute stays, as before', () => {
    expect(staying(world(BORN + 30), smith(BORN, 1000, 5000), true)).toBe(true);
  });

  test("the Search for Cain's Treehead holds his ground till he falls, out of view and two areas on (HOR-2094)", () => {
    // Born at 4:10 with 6,072 life, half of it left at 6:16, as a player's run had him: he walked off then.
    const treehead = { ...smith(250, 3353, 5000), questHeld: true } as Enemy;
    expect(staying(world(250 + 136), treehead, false)).toBe(true);
    expect(staying(world(250 + 400), treehead, false)).toBe(true);
    expect(staying(world(250 + 136), { ...treehead, questHeld: false } as Enemy, false)).toBe(false);
  });

  test('with no boss coming, being fought keeps one two minutes, as before', () => {
    // Act I's areas are a minute each: born at 3:10, fought at 4:40 (an area on), and at 5:20 (past two minutes).
    expect(staying(world(190 + 90), smith(190, 400), false)).toBe(true);
    expect(staying(world(190 + 130), smith(190, 400), false)).toBe(false);
    // Two areas on, it backs off however it's fought.
    expect(staying(world(100 + 90), smith(100, 400), false)).toBe(false);
  });
});
