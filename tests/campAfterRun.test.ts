// Back in the camp after a run (HOR-1934): a hero died, or saved and exited, with an unused shrine still standing, and
// in the camp every click threw (Pixi's "Cannot read properties of null (reading 'x')"), so none walked her and she
// could never reach the waypoint for a new run. The camp laid itself out over the run's destroyed layer, but the
// run's shrines stayed on the scenery, and a click asked each whether it was on it (HOR-1400): its name was freed.
import { readFileSync } from 'node:fs';
import { Container, Sprite } from 'pixi.js';
import { beforeEach, expect, test, vi } from 'vitest';
import { Shrines } from '../src/game/shrines.ts';

beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const start = Math.max(game.indexOf(`\n  private ${name}(`), game.indexOf(`\n  private async ${name}(`));
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

// Act I's standing stone (scenery.json's third Act I shrine), as shrineClick.test.ts has it.
const STONE = { width: 71, height: 121, anchorX: 32 / 71, anchorY: 97 / 121 };

/** A run's unused shrine at (500, 300), in Pixi's own pieces: its art and its name over it. */
function standing() {
  const shrines = new Shrines({}, () => false);
  const sprite = new Sprite();
  const label = new Container();
  label.position.set(500, 199);
  (shrines as unknown as { shrines: unknown[] }).shrines.push({ x: 500, y: 300, mode: 'NU', art: { NU: STONE }, sprite, glow: new Sprite(), label });
  return { shrines, sprite, label };
}

test("a shrine whose art and name went with the run's layer is no shrine to click, and asking doesn't throw", () => {
  const { shrines, sprite, label } = standing();
  expect(shrines.at(505, 210)).toEqual({ x: 500, y: 300 });
  // The camp clears the layer as it lays itself out (layCamp), destroying what was on it.
  sprite.destroy();
  label.destroy();
  expect(() => shrines.at(505, 210)).not.toThrow();
  expect(shrines.at(505, 210)).toBeNull();
  expect(shrines.standingAt(500, 300)).toBe(false);
});

test("the camp takes the run's shrines off the scenery, and the shrine a click was walking her to", () => {
  const lay = method('layCamp');
  const reset = lay.indexOf('this.scenery.shrines.reset(this.world)');
  expect(reset).toBeGreaterThan(lay.indexOf('this.world = this.newWorld(player)'));
  expect(lay).toContain('this.shrineGoal = null');
  // Before the camp's first frame, which is where a click asks for a shrine (steer).
  expect(reset).toBeLessThan(lay.indexOf("this.state = 'camp'"));
});

test('after a reset no shrine of the run answers a click', () => {
  const { shrines } = standing();
  shrines.reset({ time: 0 } as never);
  expect(shrines.at(505, 210)).toBeNull();
  expect(shrines.standing).toEqual([]);
});
