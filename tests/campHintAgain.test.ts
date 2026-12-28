// HOR-2778: new players still couldn't find the camp's way out (HOR-2636, HOR-2729, HOR-2769, HOR-3449, HOR-3453). The
// line naming the waypoint shows 12 s on arrival (HOR-1290), and the waypoint's name stays up over it, but a player who
// walked to the gate or the bridge first had the waypoint off the screen and the line long gone: nothing named the way
// out. Now, till the waypoint is first taken, the line comes again while it's off the screen, after a rest.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CAMP_HINT_AGAIN_MS, CAMP_HINT_MS, campHintAgain, waypointInView } from '../src/game/campHint.ts';

/** A camp wandered for `seconds`, a frame a 60th: when the line shows, with `seen` saying whether the waypoint is on the screen. */
function wander(seconds: number, seen: (t: number) => boolean, due: (t: number) => boolean = () => true) {
  const shown: number[] = [0];
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (campHintAgain(due(t), seen(t), (t - shown[shown.length - 1]) * 1000)) shown.push(t);
  }
  return shown;
}

describe("the camp's way out is named till the waypoint is taken (HOR-2778)", () => {
  test('wandering at the gate for minutes, the line comes again after each rest', () => {
    const shown = wander(300, () => false);
    const every = (CAMP_HINT_MS + CAMP_HINT_AGAIN_MS) / 1000;
    expect(shown.length).toBeGreaterThanOrEqual(Math.floor(300 / every));
    // Never on top of itself: each after the one before is down and has rested.
    for (let i = 1; i < shown.length; i++) expect(shown[i] - shown[i - 1]).toBeGreaterThanOrEqual(every - 1e-9);
  });

  test('while the waypoint is on the screen its name is up over it, so the line stays down', () => {
    expect(wander(300, () => true)).toEqual([0]);
  });

  test('once the waypoint is taken, never again', () => {
    expect(wander(300, () => false, (t) => t < 40)).toHaveLength(2);
  });

  test("the waypoint is on the screen while it lies within the view round the camera's eye", () => {
    const eye = { x: 1000, y: 500 };
    expect(waypointInView({ x: 1000, y: 500 }, eye, 640, 360)).toBe(true);
    expect(waypointInView({ x: 1600, y: 800 }, eye, 640, 360)).toBe(true);
    expect(waypointInView({ x: 1700, y: 500 }, eye, 640, 360)).toBe(false);
    expect(waypointInView({ x: 1000, y: 100 }, eye, 640, 360)).toBe(false);
    expect(waypointInView(null, eye, 640, 360)).toBe(false);
  });

  test('the camp asks each frame, after the view has moved', () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const update = game.slice(game.indexOf('  private updateCamp(dt: number) {'), game.indexOf('  private updateCamp(dt: number) {') + 6000);
    expect(update).toContain('if (campHintAgain(campHintDue(this.save), waypointInView(');
    expect(update.indexOf('campHintAgain(')).toBeGreaterThan(update.indexOf('view.update(player, dt, pointed);'));
  });
});
