// The Cow tier's hue turns the field alone (HOR-968): as a CSS filter on the whole stage it turned the floor's item
// names too, a rare's yellow read green and a magic one's blue purple. The trip paints the hue through the game (a
// filter on the field), and the floor's names lie in a container of their own, outside it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { CowTrip, COW_STEP, outOfRun } from '../src/game/cowTier.ts';
import type { Item } from '../src/game/items.ts';
import { layItem } from '../src/game/pickups.ts';
import type { World } from '../src/game/types.ts';

vi.mock('../src/game/audio.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/game/audio.ts')>()), play: vi.fn() }));
// A floor label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: () => new Sprite(Texture.WHITE),
  worldLabel: () => new Sprite(Texture.WHITE),
}));

describe("the Cow tier's hue", () => {
  test('is painted through the game, and set back as the run leaves the tier', () => {
    const paint = vi.fn();
    const trip = new CowTrip(paint, () => {});
    const world = { farm: true, terror: {}, time: COW_STEP / 2 + 3, actStart: 0, enemies: [] } as unknown as World;
    trip.update(world, 0.2);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(paint.mock.calls[0][0]).not.toBe(0);
    delete world.farm;
    trip.update(world, 0.2);
    expect(paint).toHaveBeenLastCalledWith(0);
  });

  test("is gone in the camp, the menus and the loading screen: the colours are the scene's own and the music's rate 1 (HOR-2596)", () => {
    for (const state of ['camp', 'select', 'loading']) {
      const paint = vi.fn();
      const wobble = vi.fn();
      const trip = new CowTrip(paint, wobble);
      const world = { farm: true, terror: {}, time: COW_STEP / 2 + 3, actStart: 0, enemies: [] } as unknown as World;
      trip.update(world, 0.2);
      expect(paint.mock.calls[0][0]).not.toBe(0);
      expect(outOfRun(state)).toBe(true);
      // Game's state setter stops the trip on entering these, so the camp's frames never have to.
      trip.stop();
      expect(paint).toHaveBeenLastCalledWith(0);
      expect(wobble).toHaveBeenLastCalledWith(1);
    }
    // The run's own screens keep the hue under them.
    for (const state of ['playing', 'paused', 'levelUp', 'dead']) expect(outOfRun(state)).toBe(false);
  });

  test("Game's state setter is what ends the trip, so no way out of a run can miss it (HOR-2596)", () => {
    const game = readFileSync(fileURLToPath(new URL('../src/game/Game.ts', import.meta.url)), 'utf8');
    expect(game).toMatch(/if \(outOfRun\(next\)\) this\.cowTrip\.stop\(\);/);
  });

  test("leaves the floor's names out: they lie in their own container, not the field's", () => {
    const placeholder = () => new Texture({ source: Texture.WHITE.source });
    const world = {
      difficulty: 'normal',
      time: 0,
      act: 0,
      pickups: [],
      layer: new Container(),
      labels: new Container(),
      art: { pickups: { item: placeholder() }, items: null },
      view: { halfW: 400, halfH: 300 },
    } as unknown as World;
    const rare = { id: 'rare', base: 'Short Sword', type: 'sword', rarity: 'rare', name: 'Doom Edge', level: 3, mods: [] } as unknown as Item;
    layItem(world, rare, 0, 0, true);
    const [p] = world.pickups;
    expect(p.sprite.parent).toBe(world.layer);
    expect(p.label!.parent).toBe(world.labels);
  });
});
