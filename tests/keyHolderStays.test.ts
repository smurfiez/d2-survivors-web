// HOR-6425: in a Terror tier Nihlathak holds the Key of Destruction (HOR-6157), and the Countess and the Summoner the
// other two. Each was an ordinary elite to the stage: past its first minute and two areas on, or untouched off-screen,
// it was let go and the bank took it away, key and all ("he runs before he even comes", Korean). D2's stay till
// they fall; in a tier a key holder now holds its ground as the Clone does.
import { describe, expect, test } from 'vitest';
import { staying } from '../src/game/stage.ts';
import type { Enemy, World } from '../src/game/types.ts';

const world = (time: number, terror: boolean) =>
  ({ act: 0, actStart: 0, time, player: { x: 0, y: 0 }, view: { halfW: 640, halfH: 360 }, terror: terror ? { tier: 5 } : undefined }) as unknown as World;
// Born at 1:40, untouched and far off-screen.
const holder = (key?: string) => ({ rank: 'superUnique', born: 100, life: 1000, maxLife: 1000, x: 5000, y: 0, key }) as unknown as Enemy;

describe('a key holder in a Terror tier', () => {
  test('stays past its first minute, off-screen and two areas on, till it falls', () => {
    expect(staying(world(100 + 90, true), holder('pk3'), false)).toBe(true);
    expect(staying(world(100 + 400, true), holder('pk3'), false)).toBe(true);
    // With the act boss coming too.
    expect(staying(world(100 + 400, true), holder('pk1'), true)).toBe(true);
  });

  test('an elite with no key still backs off, as before', () => {
    expect(staying(world(100 + 90, true), holder(), false)).toBe(false);
  });

  test('outside a tier, where no key drops, the holder backs off as before', () => {
    expect(staying(world(100 + 90, false), holder('pk3'), false)).toBe(false);
  });
});
