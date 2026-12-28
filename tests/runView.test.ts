// The run reads no screen and no device (HOR-1650): its view is fixed as each act begins (World.view, Game.ts runView),
// the drawing reads the screen's own (World.screen), and the field policy is the run's (monsterBank.ts FieldPolicy).
import { describe, expect, test } from 'vitest';
import { viewParam } from '../src/game/config.ts';
import { screenCentre, viewBox, viewCentre } from '../src/game/cull.ts';
import { budgetOf, DEVICE_FIELD, lookBudget, MonsterBank } from '../src/game/monsterBank.ts';
import type { World } from '../src/game/types.ts';

const MB = 1e6;

describe('the run view and the screen (cull.ts)', () => {
  const world = (screen?: World['screen']) =>
    ({ player: { x: 100, y: 50 }, view: { halfW: 533, halfH: 300, eye: { x: 90, y: 40 } }, ...(screen && { screen }) }) as unknown as World;

  test("the simulation's centre is the run view's eye; the camera's the screen's", () => {
    const w = world({ halfW: 800, halfH: 340, eye: { x: 0, y: 0 } });
    expect(viewCentre(w)).toEqual({ x: 90, y: 40 });
    expect(screenCentre(w)).toEqual({ x: 0, y: 0 });
    // A wide monitor culls by its own screen, not the run's 533 by 300.
    expect(viewBox(w, 0)).toEqual({ left: -800, right: 800, top: -340, bottom: 340 });
  });

  test("a world with no screen (a test's) draws by the run's view", () => {
    const w = world();
    expect(screenCentre(w)).toEqual({ x: 90, y: 40 });
    expect(viewBox(w, 0)).toEqual({ left: 90 - 533, right: 90 + 533, top: 40 - 300, bottom: 40 + 300 });
  });

  test('?view=WxH is half-sizes in world units, 200 to 2000 each', () => {
    expect(viewParam('533x300')).toEqual({ halfW: 533, halfH: 300 });
    expect(viewParam('533.5x300')).toEqual({ halfW: 533.5, halfH: 300 });
    for (const bad of [null, '', '533', '100x300', '533x3000', '533x300x2', '-533x300']) expect(viewParam(bad), String(bad)).toBeNull();
  });
});

describe("the run's field policy (monsterBank.ts)", () => {
  test('the bank takes the run its policy: light\'s 150 MB, whole\'s 225', () => {
    expect(budgetOf('light')).toBe(150 * MB);
    expect(budgetOf('whole')).toBe(225 * MB);
    expect(lookBudget('light')).toBe(150 * MB);
    expect(lookBudget('whole')).toBe(225 * MB);
    const bank = new MonsterBank({ missiles: {} } as never);
    // In Node the device's field is whole, until the run says otherwise.
    expect(DEVICE_FIELD).toBe('whole');
    expect(bank.field).toBe('whole');
    expect(bank.light).toBe(false);
    bank.field = 'light';
    expect(bank.light).toBe(true);
  });
});
