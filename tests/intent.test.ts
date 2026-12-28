// The player's input as tick intents (HOR-1656, src/game/intent.ts): the simulation steers by the tick's intent, which
// this machine's input is turned into once, through its own camera; never by the keys or the pointer themselves.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { STILL, worldPoint } from '../src/game/intent.ts';

describe('intents', () => {
  test('a screen point through the camera is a world point, whatever the screen', () => {
    // The layer at (640, 360) on the screen at 1.2 pixels a unit: the screen's centre is the world's origin.
    expect(worldPoint(640, 360, { x: 640, y: 360 }, 1.2)).toEqual({ x: 0, y: 0 });
    expect(worldPoint(760, 360, { x: 640, y: 360 }, 1.2)).toEqual({ x: 100, y: 0 });
    // A smaller window's: another screen, another camera, the same world point.
    expect(worldPoint(295, 422, { x: 195, y: 422 }, 1)).toEqual({ x: 100, y: 0 });
  });

  test('standing still is no direction and no point', () => {
    expect(STILL).toEqual({ move: { x: 0, y: 0 } });
    expect(Object.isFrozen(STILL)).toBe(true);
  });

  test("the run's tick steers by its intent: the input is read only to make one (Game.ts sampleIntent)", () => {
    const game = readFileSync(fileURLToPath(new URL('../src/game/Game.ts', import.meta.url)), 'utf8');
    expect(game).toContain('private steer(player: Player, intent: Intent)');
    expect(game).toContain('const intent = this.intents.shift()?.[OWN_SLOT] ?? this.sampleIntent();');
    // The keys and the pointer are read in one place.
    expect(game.match(/this\.input\.moveVector\(\)/g)).toHaveLength(1);
    expect(game.match(/this\.input\.pointer|const \{ pointer \} = this\.input/g)).toHaveLength(1);
  });
});
