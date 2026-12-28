// HOR-6675: the Cow tier's herd moos (cowTier.ts CowTrip) only while a Hell Bovine stands on the field. Once the Cow
// King falls the field empties (Game.actCleared), and a hero who stayed heard a moo every second or two for as long
// as she stayed, with no cow left: a cow's moo comes from a cow, as in D2.
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

const played: string[] = [];
vi.mock('../src/game/audio.ts', () => ({ play: (key: string) => played.push(key) }));

const { CowTrip, COW_STEP } = await import('../src/game/cowTier.ts');

const cow = (dead = false) => ({ kind: 'hellbovine', type: { id: 'hellbovine' }, dead }) as unknown as Enemy;

/** A Cow tier's world at the farm's third step, with `enemies` on its field. */
const farm = (enemies: Enemy[]) =>
  ({ farm: true, terror: 4, tristram: false, time: 3 * COW_STEP, actStart: 0, enemies }) as unknown as World;

/** Moos heard over a minute of the farm, at 60 frames a second. */
function moosOverAMinute(world: World) {
  played.length = 0;
  const trip = new CowTrip(() => {}, () => {});
  for (let i = 0; i < 3600; i++) {
    world.time += 1 / 60;
    trip.update(world, 1 / 60);
  }
  return played.filter((k) => k === 'mon.hellbovine.neutral').length;
}

describe('the herd moos', () => {
  test('while cows stand on the field, the herd moos now and then', () => {
    expect(moosOverAMinute(farm([cow(), cow()]))).toBeGreaterThan(20);
  });

  test('with the field cleared (no cow, or only dead ones), not one moo', () => {
    expect(moosOverAMinute(farm([]))).toBe(0);
    expect(moosOverAMinute(farm([cow(true), cow(true)]))).toBe(0);
  });

  test('a barrel or another monster on the field is no herd', () => {
    const barrel = { kind: 'barrel', type: { id: 'barrel' }, dead: false } as unknown as Enemy;
    expect(moosOverAMinute(farm([barrel]))).toBe(0);
  });
});
