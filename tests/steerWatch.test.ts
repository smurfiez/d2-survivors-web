// HOR-4307: two players on 20261028.2 couldn't move the hero, or moved her only diagonally, and their reports said
// nothing of the input. The steering watch sets where each input steered her against where she went, for the REPORT.
import { describe, expect, test } from 'vitest';
import { STEER_WINDOW, SteerWatch, type SteerFrame } from '../src/game/steerWatch.ts';

const DT = 1 / 60;
const now = () => 'keys none, stick 30,-30 px, pad none';

/**
 * Plays `seconds` of frames steered toward `want`, moving her by `step` a frame (her speed's way by default), and
 * returns the lines the watch noted.
 */
function play(watch: SteerWatch, seconds: number, frame: Partial<SteerFrame> & { step?: { x: number; y: number } } = {}) {
  const want = frame.want ?? { x: 1, y: 0 };
  const speed = frame.speed ?? 150;
  const step = frame.step ?? { x: want.x * speed * DT, y: want.y * speed * DT };
  const at = { ...position };
  const lines: string[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    at.x += step.x;
    at.y += step.y;
    const line = watch.step({ source: 'touch', held: false, walled: false, ...frame, want, speed, dt: DT, x: at.x, y: at.y }, now);
    if (line) lines.push(line);
  }
  position.x = at.x;
  position.y = at.y;
  return lines;
}
let position = { x: 0, y: 0 };

describe('the steering watch', () => {
  test('steering that takes her where it points notes nothing, and counts its seconds by input', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    expect(play(watch, 6, { want: { x: Math.SQRT1_2, y: -Math.SQRT1_2 } })).toEqual([]);
    expect(play(watch, 3, { source: 'keys' })).toEqual([]);
    expect(watch.describe()).toBe('keys 3 s, touch 6 s; stayed put 0 s, off course 0 s, along walls 0 s');
  });

  test('a hero who stays put while steered is noted, with her speed and the input as it is then', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    const lines = play(watch, STEER_WINDOW + 0.1, { step: { x: 0, y: 0 } });
    expect(lines).toEqual(['steering: touch toward 1.0,0.0 for 2 s, the hero stayed put (speed 150; keys none, stick 30,-30 px, pad none)']);
    expect(watch.stayed).toBeCloseTo(STEER_WINDOW, 1);
  });

  test('a speed of 0 is staying put too, not the game holding her', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    expect(play(watch, STEER_WINDOW + 0.1, { speed: 0 })[0]).toContain('the hero stayed put (speed 0;');
  });

  test('steered across and taken diagonally is off course, and says which way she went', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    const lines = play(watch, STEER_WINDOW + 0.1, { want: { x: 1, y: 0 }, step: { x: 1.8, y: 1.8 } });
    expect(lines).toEqual(['steering: touch toward 1.0,0.0 for 2 s, the hero went 0.7,0.7 (speed 150; keys none, stick 30,-30 px, pad none)']);
    expect(watch.astray).toBeCloseTo(STEER_WINDOW, 1);
  });

  test('a wall taking part of her step is counted, never noted: sliding along one is D2', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    expect(play(watch, 4.1, { walled: true, step: { x: 1.8, y: 1.8 } })).toEqual([]);
    expect(watch.walled).toBeCloseTo(4, 0);
    expect(watch.astray).toBe(0);
  });

  test('a freeze, a kick or a jump into a map holds her: those windows count for nothing', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    expect(play(watch, 4, { held: true, step: { x: 0, y: 0 } })).toEqual([]);
    expect(play(watch, 0.5, { step: { x: 0, y: 0 } })).toEqual([]);
    // Into Tristram's map: she lands far from where she stood.
    position.x += 5000;
    expect(play(watch, 2, { step: { x: 0, y: 0 } })).toEqual([]);
    expect(watch.stayed).toBe(0);
  });

  test('a click walking her, or standing, starts the window over', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    play(watch, 1.5, { step: { x: 0, y: 0 } });
    play(watch, 1, { source: null, step: { x: 3, y: 0 } });
    expect(play(watch, 1.5, { step: { x: 0, y: 0 } })).toEqual([]);
    expect(watch.stayed).toBe(0);
  });

  test('notes at most one line a minute steered, while counting every window', () => {
    position = { x: 0, y: 0 };
    const watch = new SteerWatch();
    expect(play(watch, 30.5, { step: { x: 0, y: 0 } })).toHaveLength(1);
    expect(watch.stayed).toBeCloseTo(30, 0);
    expect(play(watch, 40, { step: { x: 0, y: 0 } })).toHaveLength(1);
  });

  test('says when nothing has steered her yet', () => {
    expect(new SteerWatch().describe()).toBe('not steered yet');
  });
});
